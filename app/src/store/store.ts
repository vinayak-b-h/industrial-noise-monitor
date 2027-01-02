import { create } from 'zustand'
import {
  ExposureProfile, FactoryZone, Machine, MachineState, MitigationScenario,
  NoiseEvent, Sample, SensorNode, Severity, SimulationConfig,
  WorkspaceId,
} from '../model/types'
import { MACHINES, NODES, PHYSICAL_NODE_ID, WORKERS, ZONES } from '../model/factory'
import {
  ALPHA, ScenarioId, SCENARIOS, TICK_MS, patrol, smooth, targetFor,
} from '../adapters/simulation'
import {
  DevicePayload, connectionHint, fetchDevice, normaliseBase, pushSettings, resetDevice,
} from '../adapters/esp32'
import { Standard, classify, doseAtLevel, leq as leqOf, standardOf, twaFromDose } from '../engine/acoustics'

/** Runtime state of one zone — derived each tick from nodes and machines. */
export interface ZoneRuntime {
  id: string
  /** Level reported by the zone's sensor node (0 = no reading). */
  db: number
  /** Modelled level from the machine contributions alone (always available). */
  modelDb: number
  severity: Severity
  peak: number
  leq: number
  dose: number
  twa: number
  ttl: number
  warningSeconds: number
  dangerSeconds: number
  trend: number
  history: Sample[]
  source: 'physical' | 'simulated'
  online: boolean
  /** Epoch ms of the last sample push (history cadence). */
  lastSample: number
  energySum: number
  n: number
  statusSince: number
}

export interface Layers {
  machines: boolean
  sensors: boolean
  heat: boolean
  labels: boolean
}

export interface AppState {
  /* ---------- static model ---------- */
  zones: FactoryZone[]
  machines: Machine[]
  nodes: SensorNode[]
  workers: ExposureProfile[]
  /* ---------- runtime ---------- */
  zoneRt: Record<string, ZoneRuntime>
  events: NoiseEvent[]
  plans: MitigationScenario[]
  /* ---------- workspace / UI ---------- */
  workspace: WorkspaceId
  selectedNode: string | null
  selectedMachine: string | null
  selectedZoneId: string
  detailOpen: boolean
  theme: 'dark' | 'light'
  presentation: boolean
  heat: boolean
  layers: Layers
  /* ---------- configuration ---------- */
  mode: 'live' | 'sim'
  demo: boolean
  std: 0 | 1
  deviceBase: string
  deviceConnected: boolean
  deviceHint: string
  deviceFails: number
  lastDevice: DevicePayload | null
  sim: SimulationConfig
  /* ---------- actions ---------- */
  tick: () => void
  setWorkspace: (w: WorkspaceId) => void
  selectNode: (id: string | null) => void
  selectMachine: (id: string | null) => void
  selectZone: (id: string) => void
  setDetail: (open: boolean) => void
  toggleTheme: () => void
  setPresentation: (on: boolean) => void
  toggleHeat: () => void
  toggleLayer: (k: keyof Layers) => void
  setMode: (m: 'live' | 'sim') => void
  setStandard: (s: 0 | 1) => void
  setDeviceBase: (raw: string) => void
  sendDeviceSettings: (patch: { warn?: number; danger?: number; cal?: number; mute?: 0 | 1; std?: 0 | 1 }) => void
  resetDeviceStats: () => void
  setSim: (patch: Partial<SimulationConfig>) => void
  applyScenario: (id: ScenarioId) => void
  setMachineState: (id: string, state: MachineState) => void
  setMachineIntensity: (id: string, v: number) => void
  toggleMachine: (id: string) => void
  toggleNodeFailure: (id: string) => void
  setMachineFault: (id: string, on: boolean) => void
  ackEvent: (id: string) => void
  ackAll: () => void
  resetStats: () => void
  addPlan: (p: MitigationScenario) => void
  removePlan: (id: string) => void
  updateWorker: (id: string, patch: Partial<ExposureProfile>) => void
}

const SAMPLE_MS = 500
const MAX_HISTORY = 2400 // 20 minutes at one sample per 500 ms
const DEVICE_POLL_MS = 400

const freshZoneRt = (z: FactoryZone): ZoneRuntime => ({
  id: z.id, db: 0, modelDb: z.background, severity: 'safe', peak: 0, leq: 0, dose: 0,
  twa: 0, ttl: -1, warningSeconds: 0, dangerSeconds: 0, trend: 0, history: [],
  source: z.id === 'assembly' ? 'physical' : 'simulated', online: z.id !== 'assembly',
  lastSample: 0, energySum: 0, n: 0, statusSince: 0,
})

const initialZoneRt = (): Record<string, ZoneRuntime> =>
  Object.fromEntries(ZONES.map((z) => [z.id, freshZoneRt(z)]))

const cloneMachines = (m: Machine[]) => m.map((x) => ({ ...x }))

/** Zone modelled level: energy sum of its machines plus the zone background. */
function modelLevel(machines: Machine[], zone: FactoryZone): number {
  let e = Math.pow(10, zone.background / 10)
  for (const m of machines) {
    if (m.zoneId !== zone.id || m.noise <= 0) continue
    e += Math.pow(10, m.noise / 10)
  }
  return 10 * Math.log10(e)
}

/** Top contributors to a zone right now — the evidence behind an incident. */
function contributors(machines: Machine[], zoneId: string) {
  return machines
    .filter((m) => m.zoneId === zoneId && m.noise > 0)
    .sort((a, b) => b.noise - a.noise)
    .slice(0, 3)
    .map((m) => ({ machineId: m.id, state: m.state }))
}

/** Trend is the least-squares slope of the zone level over this window. */
export const TREND_WINDOW_MS = 5 * 60_000

/**
 * True once the zone holds a full trend window of history.
 * Before that, any slope would be dominated by the start-up transient and
 * individual duty-cycle pulses, so the UI shows "building" instead of a number.
 */
export function trendReady(rt: ZoneRuntime): boolean {
  const h = rt.history
  return h.length >= 4 && h[h.length - 1].t - h[0].t >= TREND_WINDOW_MS - 3 * SAMPLE_MS
}

function trendOf(history: Sample[], now: number): number {
  const from = now - TREND_WINDOW_MS
  const pts = history.filter((h) => h.t >= from)
  // Only report a slope when the full window is covered.
  if (pts.length < 4 || pts[0].t > from + 3 * SAMPLE_MS) return 0
  const n = pts.length
  let sx = 0, sy = 0, sxy = 0, sxx = 0
  for (const p of pts) {
    const x = (p.t - pts[0].t) / 1000
    sx += x; sy += p.db; sxy += x * p.db; sxx += x * x
  }
  const denom = n * sxx - sx * sx
  if (!denom) return 0
  const slope = (n * sxy - sx * sy) / denom // dB per second
  return slope * 3600
}

let simClock = 0
let jitter: Record<string, number> = {}
let lastDevicePoll = 0
let eventSeq = 0

const isDemo = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

export const useStore = create<AppState>((set, get) => ({
  zones: ZONES,
  machines: cloneMachines(MACHINES),
  nodes: NODES.map((n) => ({ ...n, history: [] })),
  workers: WORKERS.map((w) => ({ ...w })),
  zoneRt: initialZoneRt(),
  events: [],
  plans: [],

  workspace: 'command',
  selectedNode: null,
  selectedMachine: null,
  selectedZoneId: 'assembly',
  detailOpen: false,
  theme: 'dark',
  presentation: false,
  heat: true,
  layers: { machines: true, sensors: true, heat: true, labels: true },

  mode: 'live',
  demo: isDemo(),
  std: 0,
  deviceBase: normaliseBase(
    (typeof localStorage !== 'undefined' && localStorage.getItem('acoustiq.device')) || '',
  ),
  deviceConnected: false,
  deviceHint: isDemo()
    ? 'Demo mode — no hardware is polled; every reading is simulated.'
    : 'Waiting for the ESP32…',
  deviceFails: 0,
  lastDevice: null,
  sim: { running: true, speed: 1, scenario: 'normal' },

  /* ------------------------------------------------------------------ */
  tick: () => {
    const s = get()
    const now = Date.now()
    const std: Standard = standardOf(s.std)
    const dt = TICK_MS / 1000
    const speed = s.sim.speed
    const alpha = 1 - Math.pow(1 - ALPHA, speed)
    const machines = cloneMachines(s.machines)
    const demo = s.demo || s.mode === 'sim'

    /* ---------- 1. device poll ---------- */
    if (now - lastDevicePoll >= DEVICE_POLL_MS) {
      lastDevicePoll = now
      const base = s.deviceBase
      if (!demo && base) {
        fetchDevice(base)
          .then((d) => {
            const st = get()
            set({
              lastDevice: d,
              deviceFails: 0,
              deviceConnected: true,
              deviceHint: d.live ? 'ESP32 streaming' : 'ESP32 connected, waiting for microphone data',
              std: d.std,
              nodes: st.nodes.map((n) =>
                n.id === PHYSICAL_NODE_ID
                  ? {
                      ...n, status: 'online', live: true, db: d.db, lastUpdate: now,
                      warn: d.warn, danger: d.danger,
                      device: { leq: d.leq, twa: d.twa, dose: d.dose, peak: d.peak, ttl: d.ttl, n: d.n, std: d.std, cal: d.cal, mute: d.mute },
                    }
                  : n,
              ),
            })
          })
          .catch(() => {
            const st = get()
            const fails = st.deviceFails + 1
            set({
              deviceFails: fails,
              deviceConnected: false,
              deviceHint: connectionHint(location.protocol, st.deviceBase, fails),
              lastDevice: fails >= 4 ? null : st.lastDevice,
              nodes: st.nodes.map((n) =>
                n.id === PHYSICAL_NODE_ID && fails >= 4
                  ? { ...n, status: 'offline', live: false, device: undefined }
                  : n,
              ),
            })
          })
      } else if (!demo && !base) {
        if (s.deviceHint !== 'No ESP32 address configured — set it in Settings.') {
          set({ deviceHint: 'No ESP32 address configured — set it in Settings.' })
        }
      }
    }

    /* ---------- 2. simulation ---------- */
    if (s.sim.running) {
      simClock += TICK_MS * speed
      const ctx = { t: simClock, cfg: s.sim }

      for (const m of machines) {
        if (m.kind === 'rack') continue
        const target = targetFor(m, ctx)
        m.noise = smooth(m.noise, target)
        if (m.path) {
          const p = patrol(m, (m as Machine & { _p?: number })._p ?? 0)
          m.position = p.position
          m.rotation = p.rotation
          ;(m as Machine & { _p?: number })._p = p.progress
        }
      }
    }

    /* ---------- 3. zone + node levels ---------- */
    const zoneRt: Record<string, ZoneRuntime> = {}
    for (const z of s.zones) {
      const prev = s.zoneRt[z.id]
      const modelDb = modelLevel(machines, z)
      zoneRt[z.id] = { ...prev, modelDb }
    }

    const nodes = s.nodes.map((n) => ({ ...n, history: [...n.history] }))
    for (const n of nodes) {
      if (n.id === PHYSICAL_NODE_ID && !demo) continue // handled by the device payload
      if (n.status === 'offline') { n.db = 0; continue }
      const zt = zoneRt[n.zoneId]
      // independent, slowly mean-reverting sensor noise so two nodes never
      // match exactly, but readings stay calm (no visible flicker)
      const j = jitter[n.id] ?? 0
      const nextJ = j * 0.97 + (Math.random() - 0.5) * 0.16
      jitter[n.id] = Math.max(-0.6, Math.min(0.6, nextJ))
      n.db = Math.max(30, Math.min(120, (zt.modelDb ?? 0) + jitter[n.id]))
      n.lastUpdate = now
      if (now - (n.history.length ? n.history[n.history.length - 1].t : 0) >= SAMPLE_MS) {
        n.history.push({ t: now, db: n.db })
        if (n.history.length > MAX_HISTORY) n.history.shift()
      }
    }

    /* ---------- 4. zone statistics, severity, incidents ---------- */
    const events = [...s.events]
    for (const z of s.zones) {
      const rt = zoneRt[z.id]
      const node = nodes.find((n) => n.zoneId === z.id)!
      const online = node.status === 'online' && (z.id !== 'assembly' || demo || s.deviceConnected)
      rt.online = online
      rt.source = z.id === 'assembly' && !demo ? 'physical' : 'simulated'

      if (!online) {
        rt.db = 0
        rt.severity = classify(rt.db, node.warn, node.danger, rt.severity)
        zoneRt[z.id] = rt
        continue
      }

      const db = node.db
      rt.db = db
      rt.peak = Math.max(rt.peak, db)
      rt.energySum += Math.pow(10, db / 10)
      rt.n += 1
      rt.leq = 10 * Math.log10(rt.energySum / rt.n)
      if (db >= 80) {
        rt.dose += doseAtLevel(db, dt, std)
        rt.ttl = rt.dose >= 100 ? 0 : (100 - rt.dose) / 100 * (8 / Math.pow(2, (db - std.criterion) / std.exchange)) * 3600
      } else rt.ttl = -1
      rt.twa = rt.dose > 0 ? twaFromDose(rt.dose, std) : 0

      const sev = classify(db, node.warn, node.danger, rt.severity)
      if (sev !== rt.severity) {
        if (sev !== 'safe') {
          const open = events.find((e) => e.zoneId === z.id && e.tEnd === undefined)
          if (!open) {
            events.unshift({
              id: `E${++eventSeq}`, zoneId: z.id, nodeId: node.id, severity: sev, db,
              threshold: sev === 'danger' ? node.danger : node.warn, t: now,
              acknowledged: false, context: contributors(machines, z.id),
            })
            if (events.length > 60) events.pop()
          }
        } else {
          const open = events.find((e) => e.zoneId === z.id && e.tEnd === undefined)
          if (open) open.tEnd = now
        }
        rt.statusSince = sev === 'safe' ? 0 : now
      }
      // "above warning" must include time spent in danger as well
      if (db >= node.warn) rt.warningSeconds += dt
      if (sev === 'danger') rt.dangerSeconds += dt
      rt.severity = sev

      if (now - rt.lastSample >= SAMPLE_MS) {
        rt.lastSample = now
        rt.history.push({ t: now, db })
        if (rt.history.length > MAX_HISTORY) rt.history.shift()
        rt.trend = trendOf(rt.history, now)
      }
      zoneRt[z.id] = rt
    }

    /* ---------- 5. commit ---------- */
    set({ machines, nodes, zoneRt, events })
  },

  setWorkspace: (w) => set({ workspace: w }),
  selectNode: (id) => set({ selectedNode: id, detailOpen: id !== null }),
  selectMachine: (id) => set({ selectedMachine: id }),
  selectZone: (id) => set({ selectedZoneId: id }),
  setDetail: (open) => set({ detailOpen: open }),
  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
  setPresentation: (on) => set({ presentation: on }),
  toggleHeat: () => set((s) => ({ heat: !s.heat })),
  toggleLayer: (k) => set((s) => ({ layers: { ...s.layers, [k]: !s.layers[k] } })),

  setMode: (m) =>
    set((s) => ({
      mode: m,
      deviceConnected: m === 'live' ? s.deviceConnected : false,
      nodes: s.nodes.map((n) =>
        n.id === PHYSICAL_NODE_ID && m === 'sim'
          ? { ...n, status: 'online' as const, live: false, device: undefined }
          : n.id === PHYSICAL_NODE_ID && m === 'live' && !s.deviceConnected
            ? { ...n, status: 'offline' as const, live: false, device: undefined }
            : n,
      ),
    })),

  setStandard: (v) => {
    set({ std: v })
    const st = get()
    if (st.deviceConnected) pushSettings(st.deviceBase, { std: v })
    get().resetStats()
  },

  setDeviceBase: (raw) => {
    const base = normaliseBase(raw)
    try { localStorage.setItem('acoustiq.device', raw.trim()) } catch { /* private mode */ }
    set({ deviceBase: base, deviceFails: 0, deviceConnected: false,
          deviceHint: base ? 'Connecting to the ESP32…' : 'No ESP32 address configured — set it in Settings.' })
  },

  sendDeviceSettings: (patch) => {
    const st = get()
    pushSettings(st.deviceBase, patch)
    set({
      nodes: st.nodes.map((n) =>
        n.id === PHYSICAL_NODE_ID
          ? {
              ...n,
              warn: patch.warn ?? n.warn,
              danger: patch.danger ?? n.danger,
              device: n.device
                ? { ...n.device, cal: patch.cal ?? n.device.cal, mute: (patch.mute ?? (n.device.mute ? 1 : 0)) === 1, std: patch.std ?? n.device.std }
                : n.device,
            }
          : n,
      ),
    })
  },

  resetDeviceStats: () => {
    const st = get()
    resetDevice(st.deviceBase)
    get().resetStats()
  },

  setSim: (patch) => set((s) => ({ sim: { ...s.sim, ...patch } })),

  applyScenario: (id) =>
    set((s) => ({
      sim: { ...s.sim, scenario: id },
      machines: s.machines.map((m) => ({ ...m, ...SCENARIOS[id].apply(m) })),
    })),

  setMachineState: (id, state) =>
    set((s) => ({
      machines: s.machines.map((m) =>
        m.id === id ? { ...m, state, intensity: state === 'off' ? 0 : Math.max(m.intensity, 0.5) } : m,
      ),
    })),

  setMachineIntensity: (id, v) =>
    set((s) => ({
      machines: s.machines.map((m) =>
        m.id === id ? { ...m, intensity: v, state: v <= 0.02 ? 'off' : m.state === 'off' ? 'normal' : m.state } : m,
      ),
    })),

  toggleMachine: (id) =>
    set((s) => ({
      machines: s.machines.map((m) =>
        m.id === id ? { ...m, state: m.state === 'off' ? 'normal' : 'off', intensity: m.state === 'off' ? 0.7 : 0 } : m,
      ),
    })),

  toggleNodeFailure: (id) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id && n.kind === 'virtual'
          ? { ...n, status: n.status === 'online' ? 'offline' : 'online', db: n.status === 'online' ? 0 : n.db }
          : n,
      ),
    })),

  setMachineFault: (id, on) =>
    set((s) => ({
      machines: s.machines.map((m) =>
        m.id === id ? { ...m, state: on ? 'abnormal' : 'normal' } : m,
      ),
    })),

  ackEvent: (id) =>
    set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, acknowledged: true } : e)) })),
  ackAll: () => set((s) => ({ events: s.events.map((e) => ({ ...e, acknowledged: true })) })),

  resetStats: () =>
    set((s) => ({
      events: [],
      zoneRt: Object.fromEntries(
        s.zones.map((z) => [z.id, { ...freshZoneRt(z), source: s.zoneRt[z.id].source, online: s.zoneRt[z.id].online }]),
      ),
      nodes: s.nodes.map((n) => ({ ...n, history: [], device: n.device ? { ...n.device, dose: 0, peak: 0, leq: 0, twa: 0, n: 0, ttl: -1 } : n.device })),
    })),

  addPlan: (p) => set((s) => ({ plans: [p, ...s.plans] })),
  removePlan: (id) => set((s) => ({ plans: s.plans.filter((x) => x.id !== id) })),
  updateWorker: (id, patch) =>
    set((s) => ({ workers: s.workers.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
}))

/* ----------------------------- selectors ----------------------------- */

export const useZoneRt = (id: string) => useStore((s) => s.zoneRt[id])
export const useNode = (id: string) => useStore((s) => s.nodes.find((n) => n.id === id))
export const useStd = () => useStore((s) => standardOf(s.std))

/** Plant-wide numbers used by the Command Centre. */
export function plantSummary(s: AppState) {
  const online = s.nodes.filter((n) => n.status === 'online')
  const physical = s.nodes.filter((n) => n.kind === 'physical')
  const readings = s.zones.map((z) => s.zoneRt[z.id]).filter((r) => r.online && r.db > 0)
  const avg = readings.length ? leqOf(readings.map((r) => r.db)) : 0
  const loudest = readings.reduce<ZoneRuntime | null>(
    (a, r) => (!a || r.db > a.db ? r : a), null,
  )
  const danger = s.zones.filter((z) => s.zoneRt[z.id].severity === 'danger')
  const warning = s.zones.filter((z) => s.zoneRt[z.id].severity === 'warning')
  const openIncidents = s.events.filter((e) => !e.acknowledged)
  const workersAtRisk = s.workers.filter((w) => {
    const rt = s.zoneRt[w.zoneId]
    return rt.online && rt.db - w.ppeDb >= 85
  })
  return {
    avg, loudest, danger, warning, openIncidents, workersAtRisk,
    onlineNodes: online.length,
    physicalNodes: physical.length,
    virtualNodes: s.nodes.length - physical.length,
    measured: readings.filter((r) => r.source === 'physical').length,
  }
}

import type { Machine, MachineState, SimulationConfig } from '../model/types'

/**
 * Simulation adapter.
 *
 * Level model (one exponential smoothing step per tick):
 *
 *     L(t) = L(t-1) + alpha * ( Target(t) - L(t-1) ) + noise(t)
 *
 * alpha is chosen so a machine takes ~10 s to settle at 1x and the noise is
 * tiny (±0.06 dB), so level changes are gentle and readable rather than jumpy.
 * The physical sensor path is completely independent of this file and is
 * never smoothed.
 */

export const TICK_MS = 100
export const ALPHA = 0.02
export const NOISE_SD = 0.06

/** dB offset contributed by the 0..1 intensity control. */
export function intensityOffset(intensity: number): number {
  if (intensity <= 0.01) return -40
  return Math.max(-25, Math.min(6, 20 * Math.log10(intensity)))
}

const STATE_OFFSET: Record<MachineState, number> = {
  off: -40, normal: 0, high: 6, abnormal: 12, emergency: 18,
}

export interface SimContext {
  t: number // ms since start, for deterministic duty cycles
  cfg: SimulationConfig
}

/** Target emission for a machine right now (before smoothing). */
export function targetFor(m: Machine, ctx: SimContext): number {
  if (m.kind === 'rack' || m.baseDb === 0) return 0
  if (m.state === 'off') return 0

  let target = m.baseDb + intensityOffset(m.intensity) + STATE_OFFSET[m.state]

  // Deterministic duty cycle: [extra dB, period s, duty fraction]
  if (m.cycle && ctx.cfg.scenario !== 'quiet') {
    const phase = ((ctx.t / 1000) % m.cycle[1]) / m.cycle[1]
    if (phase < m.cycle[2]) target += m.cycle[0]
  }

  return target
}

/** One smoothing step. Returns the new emission. */
export function smooth(current: number, target: number, rnd = Math.random): number {
  if (current === 0 && target === 0) return 0
  const base = current === 0 ? target : current
  const next = base + ALPHA * (target - base) + (rnd() - 0.5) * 2 * NOISE_SD
  return Math.max(0, Math.min(125, next))
}

/** Move a patrolling machine along its path; returns new position + rotation. */
export function patrol(
  m: Machine,
  progress: number,
): { position: [number, number]; rotation: number; progress: number } {
  if (!m.path || m.path.length < 2 || m.state === 'off') {
    return { position: m.position, rotation: m.rotation, progress }
  }
  const legs: number[] = []
  let total = 0
  for (let i = 0; i < m.path.length; i++) {
    const a = m.path[i]
    const b = m.path[(i + 1) % m.path.length]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    legs.push(d)
    total += d
  }
  const speed = 2.2 // m/s — a realistic indoor forklift pace
  let dist = (progress + speed * (TICK_MS / 1000)) % (total * 2)
  const mirror = dist > total
  if (mirror) dist = total * 2 - dist

  let acc = 0
  for (let i = 0; i < legs.length; i++) {
    if (dist <= acc + legs[i]) {
      const a = m.path[i]
      const b = m.path[(i + 1) % m.path.length]
      const f = legs[i] ? (dist - acc) / legs[i] : 0
      const position: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
      const rotation = Math.atan2(b[0] - a[0], b[1] - a[1])
      return { position, rotation, progress: dist }
    }
    acc += legs[i]
  }
  return { position: m.position, rotation: m.rotation, progress: dist }
}

/** Scenario presets used by the Engineering Lab and presentation mode. */
export type ScenarioId = SimulationConfig['scenario']

export const SCENARIOS: Record<ScenarioId, { label: string; hint: string; apply: (m: Machine) => Partial<Machine> }> = {
  normal: {
    label: 'Normal shift',
    hint: 'Everything running as planned, one compressor on standby.',
    apply: () => ({}),
  },
  quiet: {
    label: 'Quiet / planned shutdown',
    hint: 'Most equipment off — the plant approaches its background level.',
    apply: (m) =>
      m.kind === 'rack' ? {} : { state: 'off', intensity: 0 },
  },
  high: {
    label: 'High-noise operation',
    hint: 'Machines pushed into their high-load operating condition.',
    apply: (m) => (m.kind === 'rack' ? {} : { state: 'high', intensity: Math.max(0.85, m.intensity) }),
  },
  emergency: {
    label: 'Emergency scenario',
    hint: 'Failing compressor and impact press — danger thresholds everywhere.',
    apply: (m) => {
      if (m.kind === 'rack') return {}
      if (m.id === 'compressor-a') return { state: 'abnormal', intensity: 1 }
      if (m.id === 'press-1') return { state: 'emergency', intensity: 1 }
      if (m.kind === 'forklift') return { state: 'emergency', intensity: 1 }
      return { state: 'normal' }
    },
  },
}

/**
 * ACOUSTIQ — shared domain model.
 *
 * Every entity that carries a number also carries provenance, so the UI can
 * never present a simulated value as a measurement (or the reverse).
 */

/** Where a number came from. */
export type ReadingSource = 'physical' | 'simulated' | 'estimated'

export type NodeKind = 'physical' | 'virtual'
export type NodeStatus = 'online' | 'offline'
export type Severity = 'safe' | 'warning' | 'danger'
export type Quality = 'good' | 'stale' | 'invalid'

/** One discrete sound-level reading. The atom of the whole application. */
export interface NoiseMeasurement {
  sensorId: string
  zoneId: string
  t: number // epoch ms
  db: number
  source: ReadingSource
  quality: Quality
}

/** A point on the timeline kept for charts (compact form of NoiseMeasurement). */
export interface Sample {
  t: number
  db: number
}

export interface SensorNode {
  id: string
  name: string
  zoneId: string
  kind: NodeKind
  status: NodeStatus
  /** Mount position in metres, [x, y, y-up], y = microphone height. */
  position: [number, number, number]
  /** Latest level, or 0 when offline. */
  db: number
  lastUpdate: number
  history: Sample[]
  /** Zone thresholds applied by this node (mirrors the ESP32 settings). */
  warn: number
  danger: number
  /** True only while a real device is answering /data. */
  live: boolean
  /** Device-reported statistics (physical node only, valid when live). */
  device?: {
    leq: number
    twa: number
    dose: number
    peak: number
    ttl: number
    n: number
    std: 0 | 1
    cal: number
    mute: boolean
  }
}

export type MachineState = 'off' | 'normal' | 'high' | 'abnormal' | 'emergency'

export type MachineKind =
  | 'cnc' | 'press' | 'grinder' | 'drill' | 'compressor' | 'dryer'
  | 'bench' | 'robot' | 'sealer' | 'labeler' | 'strapper'
  | 'conveyor' | 'palletiser' | 'forklift' | 'rack'

export interface Machine {
  id: string
  name: string
  zoneId: string
  kind: MachineKind
  /** Footprint centre on the floor plan, metres. */
  position: [number, number]
  rotation: number
  size: [number, number, number] // w, h, d in metres
  /** Nominal emission at full load, dB (free-field, 1 m). */
  baseDb: number
  state: MachineState
  /** 0..1 user-controlled load factor (Engineering Lab). */
  intensity: number
  /** Smoothed current emission, dB — updated by the simulation engine. */
  noise: number
  /** Optional duty pattern [extra dB, period s, duty fraction]. */
  cycle?: [number, number, number]
  /** Forklift patrol path (metres), empty for fixed machines. */
  path?: [number, number][]
}

export interface FactoryZone {
  id: string
  name: string
  /** [x, z, width, depth] in metres. */
  rect: [number, number, number, number]
  /** People currently assigned to this zone. */
  crew: number
  /** Irreducible background level of the zone with all machines off, dB. */
  background: number
  description: string
  /** Equipment class of the zone — used by the diagnostic engine. */
  equipment: string[]
}

export interface NoiseEvent {
  id: string
  zoneId: string
  nodeId: string
  severity: Severity
  db: number
  threshold: number
  t: number
  tEnd?: number
  acknowledged: boolean
  /** Machine states at the moment of the event — used by Source Intelligence. */
  context: { machineId: string; state: MachineState }[]
}

export interface ExposureProfile {
  id: string
  name: string
  role: string
  zoneId: string
  /** Planned shift length in hours. */
  shiftHours: number
  /** Hours already spent in the assigned zone. */
  hoursElapsed: number
  /** Hearing protection worn: dB of attenuation (0 = none). */
  ppeDb: number
  /** True when the dose is measured on the person rather than estimated. */
  measured: boolean
}

export interface MitigationScenario {
  id: string
  name: string
  kind: 'enclosure' | 'barrier' | 'isolation' | 'maintenance' | 'administrative' | 'protection'
  /** Predicted reduction at the receiver, dB. */
  reductionDb: number
  assumption: string
  /** Baseline the prediction was made from (captured when the scenario was created). */
  baselineDb: number
  targetZoneId: string
  createdAt: number
}

export type WorkspaceId =
  | 'command'
  | 'network'
  | 'source'
  | 'prevention'
  | 'exposure'
  | 'lab'
  | 'settings'

export interface SimulationConfig {
  running: boolean
  speed: 0.5 | 1 | 2
  scenario: 'normal' | 'quiet' | 'high' | 'emergency'
}

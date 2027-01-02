import type { FactoryZone, Machine, SensorNode, ExposureProfile } from './types'

/**
 * Single source of truth for the plant layout.
 * Units: metres. Floor is 40 m (x) x 24 m (z), origin at the north-west corner.
 * Y is up. All geometry in the 3-D scene, the heat map and the plan view
 * derive from these numbers, so they can never drift apart.
 */
export const FLOOR = { width: 40, depth: 24 }

export const ZONES: FactoryZone[] = [
  {
    id: 'machining', name: 'Machining Area', rect: [0, 0, 14, 10], crew: 6,
    background: 48,
    description: 'CNC lathes, mill and surface grinder. Continuous broadband noise with tonal peaks from spindle rotation.',
    equipment: ['rotating_machinery', 'motor', 'friction', 'impact'],
  },
  {
    id: 'compressor', name: 'Compressor Room', rect: [14, 0, 8, 8], crew: 1,
    background: 55,
    description: 'Air compressor and dryer. High steady broadband level, strong low-frequency content, air-borne leakage.',
    equipment: ['rotating_machinery', 'motor', 'air_leak'],
  },
  {
    id: 'handling', name: 'Material Handling', rect: [22, 0, 18, 10], crew: 4,
    background: 47,
    description: 'Inbound/outbound dock, conveyor feed and forklift traffic. Intermittent impact and vehicle noise.',
    equipment: ['conveyor', 'impact', 'vehicle'],
  },
  {
    id: 'assembly', name: 'Assembly Area', rect: [0, 12, 14, 12], crew: 10,
    background: 46,
    description: 'Assembly bench, pneumatic press and robot cell. The physical ACOUSTIQ node is installed here.',
    equipment: ['pneumatic', 'impact', 'rotating_machinery'],
  },
  {
    id: 'packaging', name: 'Packaging Area', rect: [14, 12, 12, 12], crew: 7,
    background: 47,
    description: 'Case sealing and labelling. Repetitive mechanical actuation.',
    equipment: ['impact', 'rotating_machinery', 'friction'],
  },
  {
    id: 'storage', name: 'Storage Area', rect: [26, 12, 14, 12], crew: 2,
    background: 44,
    description: 'Pallet racking and finished-goods storage. Normally the quietest area of the plant.',
    equipment: ['conveyor'],
  },
]

export const MACHINES: Machine[] = [
  // ---- Machining ----
  { id: 'cnc-lathe-1', name: 'CNC Lathe 1', zoneId: 'machining', kind: 'cnc', position: [3.6, 3.0], rotation: 0, size: [3.0, 1.9, 2.0], baseDb: 74, state: 'normal', intensity: 0.8, noise: 74, cycle: [2.5, 48, 0.3] },
  { id: 'cnc-mill-1', name: 'CNC Mill 1', zoneId: 'machining', kind: 'cnc', position: [8.8, 3.0], rotation: 0, size: [2.8, 2.0, 2.0], baseDb: 72, state: 'normal', intensity: 0.75, noise: 72, cycle: [2, 64, 0.3] },
  { id: 'grinder-1', name: 'Surface Grinder', zoneId: 'machining', kind: 'grinder', position: [6.2, 7.2], rotation: Math.PI, size: [2.0, 1.6, 1.6], baseDb: 77, state: 'normal', intensity: 0.85, noise: 77 },

  // ---- Compressor room ----
  { id: 'compressor-a', name: 'Compressor A', zoneId: 'compressor', kind: 'compressor', position: [16.6, 2.8], rotation: 0, size: [2.4, 2.1, 1.8], baseDb: 87, state: 'normal', intensity: 0.9, noise: 87 },
  { id: 'dryer-1', name: 'Air Dryer', zoneId: 'compressor', kind: 'dryer', position: [19.0, 5.4], rotation: 0, size: [1.6, 1.7, 1.4], baseDb: 67, state: 'normal', intensity: 0.7, noise: 67 },

  // ---- Assembly ----
  { id: 'assy-bench-1', name: 'Assembly Bench', zoneId: 'assembly', kind: 'bench', position: [3.6, 15.6], rotation: 0, size: [3.4, 1.1, 1.4], baseDb: 58, state: 'normal', intensity: 0.6, noise: 58 },
  { id: 'press-1', name: 'Pneumatic Press', zoneId: 'assembly', kind: 'press', position: [9.4, 15.6], rotation: 0, size: [1.8, 2.2, 1.6], baseDb: 72, state: 'normal', intensity: 0.8, noise: 72, cycle: [4, 34, 0.15] },
  { id: 'robot-1', name: 'Robot Cell', zoneId: 'assembly', kind: 'robot', position: [8.2, 20.4], rotation: 0, size: [2.6, 2.2, 2.6], baseDb: 64, state: 'normal', intensity: 0.7, noise: 64 },

  // ---- Packaging ----
  { id: 'sealer-1', name: 'Case Sealer', zoneId: 'packaging', kind: 'sealer', position: [17.4, 15.6], rotation: 0, size: [2.6, 1.7, 1.5], baseDb: 72, state: 'normal', intensity: 0.75, noise: 72, cycle: [2.5, 40, 0.3] },
  { id: 'labeler-1', name: 'Labeller', zoneId: 'packaging', kind: 'labeler', position: [20.6, 19.6], rotation: 0, size: [1.8, 1.8, 1.4], baseDb: 68, state: 'normal', intensity: 0.75, noise: 68 },

  // ---- Material handling ----
  { id: 'conveyor-1', name: 'Feed Conveyor', zoneId: 'handling', kind: 'conveyor', position: [28.5, 3.4], rotation: 0, size: [13.0, 1.3, 1.5], baseDb: 70, state: 'normal', intensity: 0.7, noise: 70 },
  { id: 'palletiser-1', name: 'Palletiser', zoneId: 'handling', kind: 'palletiser', position: [35.2, 7.0], rotation: 0, size: [2.6, 2.4, 2.6], baseDb: 75, state: 'normal', intensity: 0.75, noise: 75 },
  { id: 'forklift-1', name: 'Forklift FL-2', zoneId: 'handling', kind: 'forklift', position: [24.0, 8.2], rotation: 0, size: [2.4, 2.0, 1.4], baseDb: 78, state: 'normal', intensity: 0.8, noise: 78,
    path: [[24.0, 8.2], [37.5, 8.2], [37.5, 5.6], [24.0, 5.6]] },

  // ---- Storage (visual only, no emission) ----
  { id: 'rack-a', name: 'Pallet Racking A', zoneId: 'storage', kind: 'rack', position: [31.0, 15.5], rotation: 0, size: [7.0, 3.0, 1.2], baseDb: 0, state: 'off', intensity: 0, noise: 0 },
  { id: 'rack-b', name: 'Pallet Racking B', zoneId: 'storage', kind: 'rack', position: [31.0, 19.5], rotation: 0, size: [7.0, 3.0, 1.2], baseDb: 0, state: 'off', intensity: 0, noise: 0 },
]

/** Sensor nodes. Only SN-01 is a real ESP32 + MAX4466 assembly. */
export const NODES: SensorNode[] = [
  { id: 'SN-01', name: 'Assembly Node', zoneId: 'assembly', kind: 'physical', status: 'online', position: [6.4, 2.6, 17.4], db: 0, lastUpdate: 0, history: [], warn: 70, danger: 80, live: false },
  { id: 'SN-02', name: 'Machining Node', zoneId: 'machining', kind: 'virtual', status: 'online', position: [7.0, 2.6, 5.2], db: 0, lastUpdate: 0, history: [], warn: 75, danger: 85, live: false },
  { id: 'SN-03', name: 'Compressor Node', zoneId: 'compressor', kind: 'virtual', status: 'online', position: [18.0, 2.6, 4.8], db: 0, lastUpdate: 0, history: [], warn: 80, danger: 85, live: false },
  { id: 'SN-04', name: 'Handling Node', zoneId: 'handling', kind: 'virtual', status: 'online', position: [30.0, 2.6, 7.4], db: 0, lastUpdate: 0, history: [], warn: 77, danger: 85, live: false },
  { id: 'SN-05', name: 'Packaging Node', zoneId: 'packaging', kind: 'virtual', status: 'online', position: [20.0, 2.6, 17.6], db: 0, lastUpdate: 0, history: [], warn: 70, danger: 80, live: false },
  { id: 'SN-06', name: 'Storage Node', zoneId: 'storage', kind: 'virtual', status: 'offline', position: [33.0, 2.6, 17.6], db: 0, lastUpdate: 0, history: [], warn: 75, danger: 85, live: false },
]

/** Physical node is the assembly-line ESP32 (matches the firmware default). */
export const PHYSICAL_NODE_ID = 'SN-01'

/** People whose exposure is tracked. Dose is estimated from zone readings unless measured. */
export const WORKERS: ExposureProfile[] = [
  { id: 'W-01', name: 'Ravi Kumar', role: 'CNC Operator', zoneId: 'machining', shiftHours: 8, hoursElapsed: 3.5, ppeDb: 0, measured: false },
  { id: 'W-02', name: 'Sunita Pai', role: 'Assembly Lead', zoneId: 'assembly', shiftHours: 8, hoursElapsed: 5.0, ppeDb: 0, measured: false },
  { id: 'W-03', name: 'Imran Sheikh', role: 'Maintenance Tech', zoneId: 'compressor', shiftHours: 8, hoursElapsed: 1.2, ppeDb: 10, measured: false },
  { id: 'W-04', name: 'Deepa Nair', role: 'Packaging Operator', zoneId: 'packaging', shiftHours: 8, hoursElapsed: 6.0, ppeDb: 0, measured: false },
  { id: 'W-05', name: 'Manoj Gupta', role: 'Forklift Driver', zoneId: 'handling', shiftHours: 8, hoursElapsed: 4.0, ppeDb: 5, measured: false },
]

export const zoneById = (id: string) => ZONES.find((z) => z.id === id)!
export const machineById = (id: string) => MACHINES.find((m) => m.id === id)!
export const nodeById = (id: string) => NODES.find((n) => n.id === id)!

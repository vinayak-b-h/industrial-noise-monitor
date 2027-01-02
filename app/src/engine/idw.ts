import type { FactoryZone, SensorNode } from '../model/types'

/**
 * Spatial interpolation of the sound field over the floor plate.
 *
 * Method: Inverse Distance Weighting with power p = 2 and a smoothing
 * distance d0 = 3 m, using the classic 1/d^2 formulation:
 *
 *     L(x,y) = 10 log10( Σ wi · 10^(Li/10) ) ,   wi = (1 / (di + d0)^2) / Σ…
 *
 * i.e. the *energies* of the sensor readings are weighted, not the decibels —
 * adding sound sources means adding energy, so energy weighting is the
 * physically defensible choice.
 *
 * KNOWN LIMITATIONS (shown in the UI legend, not hidden):
 *  - no walls, no absorption, no directivity: real rooms are not free field
 *  - measured points are exact; everything between them is an ESTIMATE
 *  - accuracy degrades with distance from the nearest node
 */

export interface HeatmapPoint {
  x: number
  z: number
  db: number
  /** Nearest sensor distance, metres — lets the UI fade low-confidence cells. */
  nearest: number
}

export const IDW_POWER = 2
export const IDW_SMOOTH = 3

export function idwAt(
  x: number,
  z: number,
  nodes: { x: number; z: number; db: number }[],
): { db: number; nearest: number } {
  let num = 0
  let den = 0
  let nearest = Infinity
  for (const n of nodes) {
    const d = Math.hypot(x - n.x, z - n.z)
    if (d < nearest) nearest = d
    const w = 1 / Math.pow(d + IDW_SMOOTH, IDW_POWER)
    num += w * Math.pow(10, n.db / 10)
    den += w
  }
  if (!den) return { db: 0, nearest }
  return { db: 10 * Math.log10(num / den), nearest }
}

/** Grid over the whole floor, cell size in metres. */
export function computeHeatmap(
  nodes: SensorNode[],
  width: number,
  depth: number,
  cell = 1,
): HeatmapPoint[] {
  const sources = nodes
    .filter((n) => n.status === 'online' && n.db > 0)
    .map((n) => ({ x: n.position[0], z: n.position[2], db: n.db }))
  const out: HeatmapPoint[] = []
  if (!sources.length) return out
  for (let x = cell / 2; x < width; x += cell) {
    for (let z = cell / 2; z < depth; z += cell) {
      const { db, nearest } = idwAt(x, z, sources)
      out.push({ x, z, db, nearest })
    }
  }
  return out
}

/**
 * Colormap tuned to the levels an operating plant actually produces:
 * 55 dB green → 71 dB yellow → 77 amber → 83 orange → 89 red → 100 dark red,
 * so a 72 dB assembly area and an 86 dB compressor room are clearly distinct
 * instead of collapsing into one red field.
 */
const STOPS: [number, [number, number, number]][] = [
  [55, [37, 154, 102]],
  [64, [122, 170, 70]],
  [71, [200, 180, 40]],
  [77, [224, 161, 0]],
  [83, [214, 96, 42]],
  [89, [212, 63, 58]],
  [100, [170, 40, 60]],
]

export function heatColor(db: number): [number, number, number] {
  if (db <= STOPS[0][0]) return STOPS[0][1]
  for (let i = 1; i < STOPS.length; i++) {
    if (db <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1]
      const [b, cb] = STOPS[i]
      const t = (db - a) / (b - a)
      return [
        Math.round(ca[0] + (cb[0] - ca[0]) * t),
        Math.round(ca[1] + (cb[1] - ca[1]) * t),
        Math.round(ca[2] + (cb[2] - ca[2]) * t),
      ]
    }
  }
  return STOPS[STOPS.length - 1][1]
}

/** Which zone a floor point belongs to (null = aisle / open floor). */
export function zoneAt(x: number, z: number, zones: FactoryZone[]): FactoryZone | null {
  return (
    zones.find(
      (r) =>
        x >= r.rect[0] && x <= r.rect[0] + r.rect[2] &&
        z >= r.rect[1] && z <= r.rect[1] + r.rect[3],
    ) ?? null
  )
}

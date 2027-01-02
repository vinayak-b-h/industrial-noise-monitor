/**
 * Occupational noise mathematics.
 *
 * These formulas are carried over unchanged from the validated firmware /
 * dashboard implementation:
 *   - allowed duration  T = 8 / 2^((L - C)/E)   hours
 *   - dose              D = Σ (Δt / T) x 100
 *   - TWA               = C + (E / log10(2)) x log10(D/100)
 *   - LAeq              = 10 log10( mean(10^(L/10)) )
 *
 * NIOSH: C = 85 dBA, E = 3 dB.  OSHA: C = 90 dBA, E = 5 dB.
 * The two standards are never mixed inside one number.
 */

export interface Standard {
  id: 0 | 1
  name: string
  criterion: number
  exchange: number
}

export const NIOSH: Standard = { id: 0, name: 'NIOSH', criterion: 85, exchange: 3 }
export const OSHA: Standard = { id: 1, name: 'OSHA', criterion: 90, exchange: 5 }

export const standardOf = (id: 0 | 1): Standard => (id === 1 ? OSHA : NIOSH)

/** Level below which no dose accrues. */
export const DOSE_FLOOR = 80

/** Allowed continuous exposure at level `db`, in hours. */
export function allowedHours(db: number, std: Standard): number {
  return 8 / Math.pow(2, (db - std.criterion) / std.exchange)
}

/** Seconds of safe stay at `db` before the daily dose is exhausted. */
export function safeStaySeconds(db: number, std: Standard): number {
  if (db < DOSE_FLOOR) return Infinity
  return allowedHours(db, std) * 3600
}

/** Dose display: two decimals below 1 % so a small dose is never shown as 0.0. */
export function fmtDose(d: number): string {
  return d > 0 && d < 1 ? d.toFixed(2) : d.toFixed(1)
}

/** Human readable duration. */
export function formatDuration(seconds: number): string {
  if (!isFinite(seconds)) return 'No limit'
  const m = Math.round(seconds / 60)
  if (m < 60) return m === 0 ? (seconds > 0 ? '<1 min' : '0 min') : `${m} min`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem ? `${h} h ${rem} min` : `${h} h`
}

/** Energy-average level of a set of readings (LAeq). */
export function leq(values: number[]): number {
  if (!values.length) return 0
  let sum = 0
  for (const v of values) sum += Math.pow(10, v / 10)
  return 10 * Math.log10(sum / values.length)
}

/** Dose percentage accumulated over `seconds` at a constant level. */
export function doseAtLevel(db: number, seconds: number, std: Standard): number {
  if (db < DOSE_FLOOR) return 0
  return (seconds / 3600) / allowedHours(db, std) * 100
}

/** 8-hour TWA implied by a dose percentage. */
export function twaFromDose(dose: number, std: Standard): number {
  if (dose <= 0) return 0
  return std.criterion + (std.exchange / Math.log10(2)) * Math.log10(dose / 100)
}

/** Time until the dose reaches 100 % at a constant level, seconds (-1 if not building). */
export function timeToFullDose(dose: number, db: number, std: Standard): number {
  if (db < DOSE_FLOOR || dose >= 100) return -1
  const remain = 100 - dose
  return (remain / 100) * allowedHours(db, std) * 3600
}

export type Severity = 'safe' | 'warning' | 'danger'

/** Threshold classification with hysteresis so the badge cannot flicker. */
export function classify(
  db: number,
  warn: number,
  danger: number,
  previous: Severity,
  band = 2,
): Severity {
  let s: Severity = db >= danger ? 'danger' : db >= warn ? 'warning' : 'safe'
  if (previous === 'danger' && db > danger - band) s = 'danger'
  if (previous === 'warning' && db > warn - band && s !== 'danger') s = 'warning'
  return s
}

/** Everyday reference for a level — used in plain-language text. */
export function loudnessReference(db: number): string {
  if (db < 50) return 'a quiet library'
  if (db < 60) return 'a normal conversation'
  if (db < 70) return 'a busy office'
  if (db < 80) return 'a vacuum cleaner or busy street'
  if (db < 85) return 'heavy city traffic'
  if (db < 95) return 'a lawn mower or machine shop'
  if (db < 105) return 'a pneumatic drill'
  if (db < 115) return 'a rock concert'
  return 'a jet engine nearby (pain threshold)'
}

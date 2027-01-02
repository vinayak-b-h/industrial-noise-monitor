import type { ExposureProfile, FactoryZone } from '../model/types'
import {
  DOSE_FLOOR, Standard, doseAtLevel, formatDuration, safeStaySeconds,
  timeToFullDose, twaFromDose,
} from './acoustics'

/**
 * Occupational exposure assessment.
 *
 * Everything here is derived from a zone level and a declared standard.
 * NIOSH and OSHA are computed separately and never blended — a result always
 * names the standard that produced it.
 */

export interface ExposureResult {
  profileId: string
  /** Level at the ear, after hearing protection. */
  effectiveDb: number
  /** Zone level before protection. */
  zoneDb: number
  ppeDb: number
  /** Dose accumulated so far this shift (%). */
  doseSoFar: number
  /** Dose the full shift would deliver at the current level (%). */
  projectedDose: number
  twa: number
  remainingSafe: number
  risk: 'ok' | 'attention' | 'exceeded'
  note: string
}

export function assess(
  p: ExposureProfile,
  zone: FactoryZone,
  zoneDb: number,
  std: Standard,
): ExposureResult {
  const effectiveDb = Math.max(0, zoneDb - p.ppeDb)
  const doseSoFar = doseAtLevel(effectiveDb, p.hoursElapsed * 3600, std)
  const projectedDose = doseAtLevel(effectiveDb, p.shiftHours * 3600, std)
  // No dose accrued yet → no meaningful TWA. Feeding the floor value into the
  // inverse formula would print a nonsense ~25 dB for every untouched worker.
  const twa = doseSoFar > 0.001 ? twaFromDose(doseSoFar, std) : 0
  const remainingSafe = safeStaySeconds(effectiveDb, std)

  const risk: ExposureResult['risk'] =
    projectedDose >= 100 ? 'exceeded' : projectedDose >= 50 ? 'attention' : 'ok'

  let note: string
  if (effectiveDb < DOSE_FLOOR) {
    note = `At ${effectiveDb.toFixed(0)} dB the ${std.name} dose does not accumulate.`
  } else if (doseSoFar >= 100) {
    note = `The daily ${std.name} dose is already exhausted — remove ${p.name} from this exposure now.`
  } else if (projectedDose >= 100) {
    note = `Continuing for the full ${p.shiftHours}-hour shift would reach 100 % of the ${std.name} dose.`
  } else {
    note = `${formatDuration(remainingSafe)} of unprotected exposure remains at this level before the dose fills.`
  }

  return {
    profileId: p.id, effectiveDb, zoneDb, ppeDb: p.ppeDb,
    doseSoFar, projectedDose, twa, remainingSafe, risk, note,
  }
}

/**
 * Interactive shift calculator: "what dose does this level deliver over h hours?"
 * Returns the dose and the maximum allowed hours at that level.
 */
export function shiftCalculation(level: number, hours: number, std: Standard) {
  const capped = Math.max(0, level)
  const dose = doseAtLevel(capped, hours * 3600, std)
  const allowed = capped >= DOSE_FLOOR ? safeStaySeconds(capped, std) : Infinity
  return {
    dose,
    allowed,
    wouldExceed: dose >= 100,
    effectiveDose: dose,
    timeToFull: timeToFullDose(dose, capped, std),
  }
}

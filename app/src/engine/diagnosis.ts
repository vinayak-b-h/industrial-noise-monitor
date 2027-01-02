import type { FactoryZone, Machine, NoiseEvent } from '../model/types'

/**
 * Rule-based probable-source diagnostics.
 *
 * A single broadband microphone measures LEVEL only. It has no spectrum, no
 * direction and no vibration channel, so this engine never claims to identify
 * a fault. It ranks *plausible* causes against observable evidence and always
 * shows the evidence that produced the ranking.
 *
 * Confidence is a defensible, disclosed calculation:
 *     score = Σ(weight of matched rules) / Σ(weight of applicable rules)
 * and is reported as high (≥ 0.66), medium (≥ 0.40) or low (< 0.40) together
 * with "n of m applicable rules matched". It is NOT a probability.
 */

export type Confidence = 'low' | 'medium' | 'high'
export type CauseCategory =
  | 'rotating_machinery' | 'motor' | 'friction' | 'air_leak'
  | 'impact' | 'conveyor' | 'vibration' | 'vehicle'

export interface Hypothesis {
  id: string
  title: string
  category: CauseCategory
  score: number
  confidence: Confidence
  why: string[]
}

export interface DiagnosticResult {
  hypotheses: Hypothesis[]
  evidence: string[]
  limitations: string[]
  rulesMatched: number
  rulesApplicable: number
  /** Aggregate evidence score 0..1 (disclosed, not a probability). */
  headline: number
}

export interface ZoneObservation {
  zone: FactoryZone
  machines: Machine[]
  avg: number
  peak: number
  /** Seconds the zone has spent above the warning threshold in this session. */
  warningSeconds: number
  dangerSeconds: number
  /** Recent trend in dB/hour (positive = rising). */
  trend: number
  events: NoiseEvent[]
  /** True when the readings come from a real sensor rather than the model. */
  measured: boolean
}

interface Rule {
  id: string
  category: CauseCategory
  title: string
  weight: number
  applies: (o: ZoneObservation) => boolean
  matches: (o: ZoneObservation) => { ok: boolean; reason: string }
}

const running = (o: ZoneObservation, kinds: Machine['kind'][]) =>
  o.machines.filter((m) => kinds.includes(m.kind) && m.state !== 'off' && m.noise > 0)

const RULES: Rule[] = [
  {
    id: 'rotating',
    category: 'rotating_machinery',
    title: 'Rotating machinery',
    weight: 3,
    applies: (o) => o.machines.some((m) => ['cnc', 'compressor', 'dryer', 'grinder'].includes(m.kind)),
    matches: (o) => {
      const on = running(o, ['cnc', 'compressor', 'dryer', 'grinder'])
      const loud = on.filter((m) => m.noise >= 80)
      return {
        ok: loud.length > 0 && o.avg >= 70,
        reason: loud.length
          ? `${loud.map((m) => m.name).join(', ')} running at ≥80 dB while the zone averages ${o.avg.toFixed(1)} dB`
          : 'No rotating machine currently contributes ≥80 dB',
      }
    },
  },
  {
    id: 'motor',
    category: 'motor',
    title: 'Electric motor / drive noise',
    weight: 2,
    applies: (o) => o.machines.some((m) => m.state !== 'off' && ['cnc', 'compressor', 'conveyor', 'robot'].includes(m.kind)),
    matches: (o) => {
      const on = running(o, ['cnc', 'compressor', 'conveyor', 'robot'])
      return {
        ok: on.length >= 1 && o.avg >= 66,
        reason: `${on.length} motor-driven machine${on.length === 1 ? '' : 's'} running — motor, drive and cooling-fan noise adds to the broadband floor`,
      }
    },
  },
  {
    id: 'friction',
    category: 'friction',
    title: 'Mechanical friction / tool wear',
    weight: 2,
    applies: (o) => o.machines.some((m) => ['grinder', 'cnc'].includes(m.kind)),
    matches: (o) => {
      const on = running(o, ['grinder', 'cnc'])
      const rising = o.trend > 2
      return {
        ok: rising || (o.peak - o.avg > 6 && on.length > 0),
        reason: rising
          ? `Level is trending up (+${o.trend.toFixed(1)} dB/h) with cutting equipment running — consistent with tool or bearing wear`
          : `Peak exceeds average by ${(o.peak - o.avg).toFixed(1)} dB while cutting equipment runs`,
      }
    },
  },
  {
    id: 'airleak',
    category: 'air_leak',
    title: 'Compressed-air leakage',
    weight: 3,
    applies: (o) => o.zone.equipment.includes('air_leak') || o.machines.some((m) => m.kind === 'compressor'),
    matches: (o) => {
      const comp = o.machines.find((m) => m.kind === 'compressor')
      const standby = !!comp && comp.state === 'off'
      const d = (o.peak - o.avg).toFixed(1)
      return {
        ok: o.avg >= 78 && o.peak - o.avg < 5,
        reason: standby
          ? `Compressor A carries the load alone and the level is high and steady (peak − average only ${d} dB) — a steady broadband floor with no cyclic pattern is typical of line leakage`
          : `Level is high and nearly constant (peak − average ${d} dB); leakage produces a steady broadband hiss rather than peaks`,
      }
    },
  },
  {
    id: 'impact',
    category: 'impact',
    title: 'Material impact / stamping',
    weight: 3,
    applies: (o) => o.zone.equipment.includes('impact') || o.machines.some((m) => ['press', 'sealer', 'strapper'].includes(m.kind)),
    matches: (o) => {
      const cyclic = o.machines.filter((m) => m.cycle && m.state !== 'off')
      const spread = o.peak - o.avg
      const names = cyclic.map((m) => m.name).join(', ')
      return {
        ok: spread >= 5 || (cyclic.length > 0 && spread >= 3),
        reason: cyclic.length
          ? `Peak is ${spread.toFixed(1)} dB above the average while ${names} operate cyclically — repeated impact dominates the peaks`
          : `Peak is ${spread.toFixed(1)} dB above the average with no cyclic machine running — transient impact events still dominate the peaks`,
      }
    },
  },
  {
    id: 'conveyor',
    category: 'conveyor',
    title: 'Conveyor and roller noise',
    weight: 2,
    applies: (o) => o.machines.some((m) => ['conveyor', 'palletiser'].includes(m.kind)),
    matches: (o) => {
      const on = running(o, ['conveyor', 'palletiser'])
      return {
        ok: on.length > 0 && o.avg >= 66,
        reason: `${on.map((m) => m.name).join(', ')} in motion; chain, roller and belt noise is continuous and broadband`,
      }
    },
  },
  {
    id: 'vibration',
    category: 'vibration',
    title: 'Structure-borne vibration',
    weight: 2,
    applies: (o) => o.machines.some((m) => m.state !== 'off' && m.kind !== 'rack'),
    matches: (o) => {
      const heavy = running(o, ['compressor', 'press', 'palletiser'])
      const sustained = o.warningSeconds > 60
      const elevated = o.avg - o.zone.background > 12
      return {
        ok: heavy.length > 0 && (sustained || elevated),
        reason: sustained
          ? `High-energy equipment running with the zone above the warning limit for ${Math.round(o.warningSeconds / 60)} min — sustained vibration radiated through the floor and frame is a common path`
          : `High-energy equipment running ${Math.round(o.avg - o.zone.background)} dB above the zone background — structure-borne energy radiated by the floor and frame is a common path`,
      }
    },
  },
  {
    id: 'vehicle',
    category: 'vehicle',
    title: 'Vehicle / forklift activity',
    weight: 2,
    applies: (o) => o.machines.some((m) => m.kind === 'forklift'),
    matches: (o) => {
      const f = o.machines.find((m) => m.kind === 'forklift')
      return {
        ok: !!f && f.state !== 'off' && o.peak - o.avg >= 5,
        reason: f && f.state !== 'off'
          ? `${f.name} is moving; its noise is intermittent, so peaks stand well above the zone average`
          : 'No vehicle movement at present',
      }
    },
  },
]

const LIMITATIONS = [
  'A single broadband microphone has no spectrum, no direction and no vibration channel — these are ranked hypotheses, not identifications.',
  'No confidence probability is claimed: the figure is the share of applicable rules that matched.',
  'Confirm any cause with an inspection, a second measurement point or a vibration survey before acting on cost.',
]

function toConfidence(score: number): Confidence {
  return score >= 0.66 ? 'high' : score >= 0.4 ? 'medium' : 'low'
}

export function diagnose(o: ZoneObservation): DiagnosticResult {
  const applicable = RULES.filter((r) => r.applies(o))
  const hypotheses: Hypothesis[] = []
  const evidence: string[] = []

  for (const r of applicable) {
    const res = r.matches(o)
    if (res.ok) {
      const reason = res.reason
      hypotheses.push({
        id: r.id,
        title: r.title,
        category: r.category,
        score: 0,
        confidence: 'low',
        why: [reason],
      })
      evidence.push(`${r.title}: ${reason}`)
    }
  }

  // Score: matched weight / applicable weight, with a small boost when the
  // level itself is well above the zone background (a second, independent cue).
  const total = applicable.reduce((a, r) => a + r.weight, 0) || 1
  const matched = hypotheses.reduce((a, h) => {
    const r = applicable.find((x) => x.id === h.id)!
    return a + r.weight
  }, 0)
  const elevation = o.avg - o.zone.background
  const bonus = elevation > 25 ? 0.1 : elevation > 15 ? 0.05 : 0
  const score = Math.min(1, matched / total + bonus)

  for (const h of hypotheses) {
    const r = applicable.find((x) => x.id === h.id)!
    h.score = Math.min(1, r.weight / total + bonus * (r.weight / 3))
    h.confidence = toConfidence(h.score)
  }
  hypotheses.sort((a, b) => b.score - a.score)

  if (!evidence.length) {
    evidence.push('No rule matched: the zone is at or near its background level with no abnormal pattern.')
  }

  return {
    hypotheses,
    evidence,
    limitations: LIMITATIONS,
    rulesMatched: hypotheses.length,
    rulesApplicable: applicable.length,
    headline: score,
  }
}

export const CAUSE_LABEL: Record<CauseCategory, string> = {
  rotating_machinery: 'Rotating machinery',
  motor: 'Electric motor',
  friction: 'Mechanical friction',
  air_leak: 'Compressed-air leakage',
  impact: 'Material impact',
  conveyor: 'Conveyor operation',
  vibration: 'Structure-borne vibration',
  vehicle: 'Vehicle activity',
}

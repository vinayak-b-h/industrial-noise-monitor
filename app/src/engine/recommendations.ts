import type { Hypothesis } from './diagnosis'

/**
 * Mitigation recommendations, organised by the Hierarchy of Controls
 * (elimination → engineering → administrative → PPE), and the prediction
 * model used by the Mitigation Planner.
 *
 * Reduction figures are literature-typical *expected* values for well-executed
 * interventions. They are always presented as predictions, never as results.
 */

export type ControlLevel = 'engineering' | 'administrative' | 'protection'

export interface Recommendation {
  id: string
  level: ControlLevel
  action: string
  detail: string
  /** Typical reduction at the receiver, dB (0 for PPE — it acts at the ear). */
  typicalDb: number
}

const BY_CATEGORY: Partial<Record<string, Recommendation[]>> = {
  rotating_machinery: [
    { id: 'r-enclosure', level: 'engineering', action: 'Acoustic enclosure', detail: 'Box the machine with a steel/absorptive sandwich enclosure, 50 mm mineral-wool lining, sealed doors and damped panels. Allow for cooling-air attenuated inlets.', typicalDb: 15 },
    { id: 'r-isolation', level: 'engineering', action: 'Vibration isolation', detail: 'Mount the machine on resilient pads or inertia blocks so structure-borne energy does not radiate from the frame and floor.', typicalDb: 4 },
    { id: 'r-maint', level: 'engineering', action: 'Maintenance and lubrication', detail: 'Correct bearing wear, alignment and imbalance — a worn bearing typically adds several dB before it becomes audible as a fault.', typicalDb: 3 },
  ],
  motor: [
    { id: 'r-fan', level: 'engineering', action: 'Quiet the cooling path', detail: 'Fit silencers or lined ducting on motor cooling-air paths and replace damaged fan guards that rattle.', typicalDb: 3 },
    { id: 'r-isolation', level: 'engineering', action: 'Vibration isolation', detail: 'Resilient mounts between motor and frame reduce the radiated surface area that is actually driven.', typicalDb: 4 },
  ],
  friction: [
    { id: 'r-maint', level: 'engineering', action: 'Tool and bearing maintenance', detail: 'Regrind or replace tooling, re-cut worn guides and re-lubricate sliding surfaces. Rising level with cutting equipment is the classic wear signature.', typicalDb: 4 },
    { id: 'r-lube', level: 'engineering', action: 'Lubrication schedule', detail: 'Add lubrication to the planned maintenance schedule; dry friction raises both level and surface temperature.', typicalDb: 2 },
  ],
  air_leak: [
    { id: 'r-leak', level: 'engineering', action: 'Compressed-air leak survey', detail: 'Ultrasonic leak survey across the ring main, repair couplings and replace failing hoses. Leaks are continuous broadband sources and are pure waste.', typicalDb: 5 },
    { id: 'r-intake', level: 'engineering', action: 'Intake silencer', detail: 'Fit an absorptive intake silencer and enclosure around the compressor package.', typicalDb: 10 },
  ],
  impact: [
    { id: 'r-damp', level: 'engineering', action: 'Damping and soft tooling', detail: 'Add constrained-layer damping to struck surfaces and use polyurethane-faced tools to lengthen impact time.', typicalDb: 5 },
    { id: 'r-barrier', level: 'engineering', action: 'Local sound barrier', detail: 'A screen between the impact source and the operator position interrupts the direct path; effective where the receiver is not in the free field.', typicalDb: 6 },
    { id: 'r-schedule', level: 'administrative', action: 'Schedule impact work', detail: 'Batch noisy stamping/sealing into blocks so exposure time — not the peak level — is what gets reduced.', typicalDb: 0 },
  ],
  conveyor: [
    { id: 'r-roller', level: 'engineering', action: 'Roller and chain maintenance', detail: 'Replace seized rollers, re-tension the belt and lubricate the chain. Roller rattle is the dominant conveyor source.', typicalDb: 4 },
    { id: 'r-isolation', level: 'engineering', action: 'Isolate the frame', detail: 'Break the structural path with resilient mounts at the frame legs so the conveyor does not use the building as a sounding board.', typicalDb: 3 },
  ],
  vibration: [
    { id: 'r-isolation', level: 'engineering', action: 'Break the structural path', detail: 'Inertia bases, resilient feet and flexible pipe connections stop the floor and frame radiating the machine energy.', typicalDb: 4 },
    { id: 'r-enclosure', level: 'engineering', action: 'Treat the radiating surface', detail: 'Apply damping and absorption to the large panel that is actually radiating rather than enclosing the source itself.', typicalDb: 5 },
  ],
  vehicle: [
    { id: 'r-route', level: 'administrative', action: 'Route and schedule traffic', detail: 'Keep forklifts away from the workstation line of sight, batch movements and mark quiet routes.', typicalDb: 0 },
    { id: 'r-maint', level: 'engineering', action: 'Vehicle maintenance', detail: 'Service brake, mast and reverse-beeper noise; fit solid tyres where the floor allows.', typicalDb: 3 },
  ],
}

const BASE: Recommendation[] = [
  { id: 'r-admin', level: 'administrative', action: 'Rotate and limit exposure time', detail: 'Rotate workers through the noisy area and keep a written record of time spent — this reduces dose without changing the level.', typicalDb: 0 },
  { id: 'r-ppe', level: 'protection', action: 'Hearing protection', detail: 'Earplugs or earmuffs rated for the measured level are required above the danger limit and are the last line of defence, not the first.', typicalDb: 0 },
]

/** Recommendations for a zone, ordered by control level (engineering first). */
export function recommendationsFor(hypotheses: Hypothesis[]): Recommendation[] {
  const seen = new Map<string, Recommendation>()
  for (const h of hypotheses) {
    for (const r of BY_CATEGORY[h.category] ?? []) seen.set(r.id, r)
  }
  for (const r of BASE) seen.set(r.id, r)
  const order: Record<ControlLevel, number> = { engineering: 0, administrative: 1, protection: 2 }
  return [...seen.values()].sort((a, b) => order[a.level] - order[b.level] || b.typicalDb - a.typicalDb)
}

/* ------------------------- Mitigation planner ------------------------- */

export interface Intervention {
  id: string
  name: string
  reductionDb: number
  assumption: string
}

export const INTERVENTIONS: Intervention[] = [
  { id: 'enclosure', name: 'Full acoustic enclosure', reductionDb: 15, assumption: 'Steel/absorptive sandwich panels, 50 mm absorptive lining, sealed doors, attenuated cooling inlets — typical for a properly built enclosure around one machine.' },
  { id: 'partial-enclosure', name: 'Partial enclosure / acoustic hood', reductionDb: 8, assumption: 'Three-sided hood with an open face for loading; the open face limits the attainable reduction.' },
  { id: 'barrier', name: 'Freestanding sound barrier', reductionDb: 6, assumption: '2 m absorptive screen between source and receiver with the receiver outside the diffraction zone; no room reflections accounted for.' },
  { id: 'isolation', name: 'Vibration isolation mounts', reductionDb: 4, assumption: 'Resilient mounts interrupting the structure-borne path; assumes the airborne path is secondary.' },
  { id: 'maintenance', name: 'Maintenance and lubrication', reductionDb: 3, assumption: 'Restores the machine toward its design condition; assumes wear is the dominant excess.' },
  { id: 'leak-repair', name: 'Compressed-air leak repair', reductionDb: 5, assumption: 'Ultrasonic survey and repair of the ring main; assumes leaks contribute materially to the steady level.' },
  { id: 'damping', name: 'Constrained-layer damping', reductionDb: 5, assumption: 'Damping treatment on the radiating panel; assumes a lightly damped metal surface is the radiator.' },
  { id: 'administrative', name: 'Exposure-time reduction (rotation)', reductionDb: 0, assumption: 'Does not change the level — reduces the dose by reducing time. Shown as 0 dB on purpose.' },
]

export interface Prediction {
  baseline: number
  predicted: number
  improvement: number
  /** Text explaining what the number does and does not include. */
  caveats: string[]
}

export function predict(baseline: number, iv: Intervention, background: number): Prediction {
  const predicted = Math.max(background + 1, baseline - iv.reductionDb)
  return {
    baseline,
    predicted,
    improvement: baseline - predicted,
    caveats: [
      'PREDICTED, not measured — this is a model output from the assumption below.',
      iv.assumption,
      'Free-field estimate at a single receiver point; flanking paths, room reflections and leakage are not modelled. Verify with a before/after measurement.',
      ...(baseline <= background + 2
        ? ['The zone is already close to its background level, so there is little left for the source treatment to remove.']
        : []),
    ],
  }
}

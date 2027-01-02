import React, { useMemo, useState } from 'react'
import { Panel, SectionNote } from '../ui/bits'
import { useStore } from '../store/store'
import { diagnose } from '../engine/diagnosis'
import { INTERVENTIONS, predict, recommendationsFor } from '../engine/recommendations'

const LEVELS = {
  engineering: { label: 'Engineering controls', hint: 'Remove or reduce the source — the most effective tier' },
  administrative: { label: 'Administrative controls', hint: 'Change how the work is organised — reduces dose, not level' },
  protection: { label: 'Personal protection', hint: 'Last line of defence, worn by the person' },
} as const
const LEVEL_COLOR: Record<string, string> = {
  engineering: 'var(--accent)', administrative: 'var(--warn)', protection: 'var(--muted)',
}
const LEVEL_WORD: Record<string, string> = {
  engineering: 'engineering', administrative: 'admin', protection: 'PPE',
}

export default function PreventiveMeasures() {
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  const machines = useStore((s) => s.machines)
  const events = useStore((s) => s.events)
  const selectedZoneId = useStore((s) => s.selectedZoneId)
  const selectZone = useStore((s) => s.selectZone)
  const setWorkspace = useStore((s) => s.setWorkspace)

  const zone = zones.find((z) => z.id === selectedZoneId)!
  const rt = zoneRt[zone.id]
  const zoneMachines = machines.filter((m) => m.zoneId === zone.id)
  const avg = rt.n > 0 ? rt.leq : rt.db

  const diag = useMemo(() => {
    if (!rt.online) return null
    return diagnose({
      zone,
      machines: zoneMachines,
      avg,
      peak: rt.peak,
      warningSeconds: rt.warningSeconds,
      dangerSeconds: rt.dangerSeconds,
      trend: rt.trend,
      events: events.filter((e) => e.zoneId === zone.id),
      measured: rt.source === 'physical',
    })
  }, [zone, zoneMachines, rt, avg, events])

  const recs = diag ? recommendationsFor(diag.hypotheses) : []

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Preventive Measures</h1>
          <p>
            Prevent noise at the source. Controls follow the <b>hierarchy of controls</b> —
            engineering first, then administrative, then personal protection — with an expected
            reduction for each, a <b>simulated</b> before/after estimate and a before/after
            verification you fill in after implementation. Predictions are never shown as
            measurements.
          </p>
        </div>
        <div className="acts">
          <div className="btn-group">
            {zones.map((z) => (
              <button
                key={z.id}
                className={`btn sm ${z.id === zone.id ? 'on' : ''}`}
                onClick={() => selectZone(z.id)}
              >
                {z.name.replace(' Area', '').replace(' Room', '')}
              </button>
            ))}
          </div>
          <button className="btn sm" onClick={() => setWorkspace('source')}>
            Source diagnosis →
          </button>
        </div>
      </div>

      {!rt.online && (
        <div className="banner warn" style={{ marginBottom: 12 }}>
          <span>▲</span>
          <span>
            <b>{zone.name} has no reporting sensor.</b> The zone model still runs, but the
            platform will not present modelled numbers as measurements. Restore the node in the
            Acoustic Network or switch to simulation mode.
          </span>
        </div>
      )}

      <div className="split" style={{ gridTemplateColumns: 'minmax(0, 1fr) 430px' }}>
        <div className="stack">
          {/* ---------------- A. recommended controls ---------------- */}
          <Panel
            title={<h2>A · Recommended controls</h2>}
            acts={<span className="chip">hierarchy of controls</span>}
          >
            {!diag && <div className="empty">Restore the sensor to see recommended controls.</div>}
            {diag && (
              <>
                <div className="xs muted" style={{ marginBottom: 10 }}>
                  For <b>{zone.name}</b>, ranked from most effective to least effective.
                  Reductions marked <b>≈</b> are literature-typical expectations — not measurements
                  of this plant.
                </div>
                <div className="stack" style={{ gap: 12 }}>
                  {(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map((lvl) => {
                    const items = recs.filter((r) => r.level === lvl)
                    if (!items.length) return null
                    return (
                      <div key={lvl}>
                        <div className="label" style={{ color: LEVEL_COLOR[lvl] }}>{LEVELS[lvl].label}</div>
                        <div className="xs muted" style={{ margin: '2px 0 6px' }}>{LEVELS[lvl].hint}</div>
                        <div className="stack" style={{ gap: 7 }}>
                          {items.map((r) => (
                            <div key={r.id} style={{ borderLeft: `3px solid ${LEVEL_COLOR[lvl]}`, paddingLeft: 8 }}>
                              <div className="row between">
                                <b style={{ fontSize: 12.5 }}>{r.action}</b>
                                {r.typicalDb > 0
                                  ? <span className="badge cyan">≈ −{r.typicalDb} dB</span>
                                  : <span className="badge">{LEVEL_WORD[lvl]}</span>}
                              </div>
                              <div className="xs muted" style={{ marginTop: 2 }}>{r.detail}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
            <div className="divider" />
            <div className="row between">
              <span className="xs muted">
                Controls are only as good as the diagnosis behind them — evidence is in Source Intelligence.
              </span>
              <button className="btn sm" onClick={() => setWorkspace('source')}>
                Diagnose sources →
              </button>
            </div>
          </Panel>
        </div>

        <div className="stack">
          {/* ---------------- B. estimate one intervention ---------------- */}
          <Panel
            title={<h2>B · Estimate one intervention</h2>}
            acts={<span className="chip warn">simulated prediction</span>}
          >
            <MitigationPlanner
              baseline={rt.online ? avg : zone.background}
              background={zone.background}
              zoneId={zone.id}
            />
          </Panel>

          {/* ---------------- C. verification ---------------- */}
          <Verification baseline={rt.online ? avg : zone.background} zoneName={zone.name} />
        </div>
      </div>
    </>
  )
}

function MiniStat({ label, value, unit, big }: { label: string; value: string; unit?: string; big?: boolean }) {
  return (
    <div className="kpi" style={{ padding: '8px 10px' }}>
      <div className="k-label">{label}</div>
      <div className="k-value" style={{ fontSize: big ? 22 : 17 }}>
        {value}{unit && <span className="unit">{unit}</span>}
      </div>
    </div>
  )
}

/* --------------------------- mitigation planner --------------------------- */

function MitigationPlanner({ baseline, background, zoneId }: { baseline: number; background: number; zoneId: string }) {
  const [ivId, setIvId] = useState<string>(INTERVENTIONS[0].id)
  const plans = useStore((s) => s.plans)
  const addPlan = useStore((s) => s.addPlan)
  const removePlan = useStore((s) => s.removePlan)
  const iv = INTERVENTIONS.find((i) => i.id === ivId)!
  const p = predict(baseline, iv, background)

  return (
    <>
      <div className="field">
        <label>Intervention</label>
        <select value={ivId} onChange={(e) => setIvId(e.target.value)}>
          {INTERVENTIONS.map((i) => (
            <option key={i.id} value={i.id}>{i.name} · −{i.reductionDb} dB typical</option>
          ))}
        </select>
      </div>

      <div className="grid g-3" style={{ gap: 8, marginTop: 10 }}>
        <MiniStat label="Baseline" value={baseline.toFixed(1)} unit="dB" big />
        <MiniStat label="Predicted" value={p.predicted.toFixed(1)} unit="dB" big />
        <MiniStat label="Improvement" value={`−${p.improvement.toFixed(1)}`} unit="dB" big />
      </div>

      <div style={{ margin: '12px 0 4px' }}>
        <div className="row between xs muted"><span>Before</span><span>{baseline.toFixed(1)} dB</span></div>
        <div className="meter" style={{ height: 14, marginBottom: 5 }}>
          <i style={{ width: `${Math.min(100, baseline)}%`, background: 'var(--danger)' }} />
        </div>
        <div className="row between xs muted"><span>After (predicted)</span><span>{p.predicted.toFixed(1)} dB</span></div>
        <div className="meter" style={{ height: 14 }}>
          <i style={{ width: `${Math.min(100, p.predicted)}%`, background: 'var(--ok)' }} />
        </div>
        <div className="xs muted" style={{ marginTop: 5 }}>
          {p.improvement >= 10
            ? 'A double-digit reduction would move this zone well clear of the danger limit.'
            : p.improvement >= 5
              ? 'A useful reduction, but hearing protection is still required above the danger limit.'
              : 'A small reduction at this receiver — pair it with exposure control.'}
        </div>
      </div>

      <SectionNote>
        {p.caveats.map((c, i) => <div key={i}>· {c}</div>)}
      </SectionNote>

      <div className="row" style={{ marginTop: 10 }}>
        <button
          className="btn primary sm"
          onClick={() =>
            addPlan({
              id: `P${Date.now()}`, name: iv.name, kind: iv.id.includes('admin') ? 'administrative' : iv.id.includes('protection') ? 'protection' : iv.id.includes('isolation') ? 'isolation' : iv.id.includes('maintenance') || iv.id.includes('leak') || iv.id.includes('damping') ? 'maintenance' : iv.id.includes('barrier') ? 'barrier' : 'enclosure',
              reductionDb: iv.reductionDb, assumption: iv.assumption, baselineDb: baseline,
              targetZoneId: zoneId, createdAt: Date.now(),
            })
          }
        >
          Save scenario
        </button>
        <span className="xs muted">{plans.length} saved</span>
      </div>

      {plans.length > 0 && (
        <>
          <div className="divider" />
          <div className="stack" style={{ gap: 6 }}>
            {plans.map((pl) => (
              <div key={pl.id} className="row between" style={{ border: '1px solid var(--line-soft)', borderRadius: 4, padding: '6px 8px' }}>
                <div>
                  <b style={{ fontSize: 12.5 }}>{pl.name}</b>
                  <div className="xs muted">
                    {pl.baselineDb.toFixed(1)} → {Math.max(0, pl.baselineDb - pl.reductionDb).toFixed(1)} dB · predicted −{pl.reductionDb} dB
                  </div>
                </div>
                <button className="btn sm ghost" onClick={() => removePlan(pl.id)}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

/* ------------------------------ verification ------------------------------ */

function Verification({ baseline, zoneName }: { baseline: number; zoneName: string }) {
  const [after, setAfter] = useState('')
  const [note, setNote] = useState('')
  const measured = after === '' ? null : Number(after)
  const reduction = measured !== null && !Number.isNaN(measured) ? baseline - measured : null

  return (
    <Panel title={<h2>C · Verify after implementation</h2>} acts={<span className="chip">before / after</span>}>
      <div className="xs muted" style={{ marginBottom: 8 }}>
        Compare the current baseline for <b>{zoneName}</b> with a reading you take under the
        <b> same operating state</b> after the intervention. Enter it yourself — the platform
        never invents a measurement.
      </div>

      <div className="grid g-2" style={{ gap: 8 }}>
        <div className="field">
          <label>Baseline (current)</label>
          <input type="text" value={`${baseline.toFixed(1)} dB`} readOnly />
        </div>
        <div className="field">
          <label>Measured after intervention</label>
          <input
            type="number" step="0.1" placeholder="e.g. 74.5" value={after}
            onChange={(e) => setAfter(e.target.value)}
          />
        </div>
      </div>

      <div className="field" style={{ marginTop: 8 }}>
        <label>Condition notes (machine state, load, time)</label>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. same machine load, 14:20" />
      </div>

      {reduction !== null && !Number.isNaN(reduction) && (
        <>
          <div className="divider" />
          <div className="grid g-2" style={{ gap: 8 }}>
            <MiniStat label="Actual reduction" value={reduction > 0 ? `−${reduction.toFixed(1)}` : `+${Math.abs(reduction).toFixed(1)}`} unit="dB" big />
            <MiniStat label="Reading" value={measured!.toFixed(1)} unit="dB" big />
          </div>
          <div style={{ marginTop: 8 }}>
            <SectionNote kind={reduction > 0 ? 'est' : 'warn'}>
              {reduction > 0
                ? 'Measured improvement. Confirm the operating state matched the baseline before treating this as the intervention effect.'
                : 'The reading is not lower than the baseline — check that the machine state, load and time of day match the baseline condition.'}
              {note && <> Notes: {note}</>}
            </SectionNote>
          </div>
        </>
      )}
    </Panel>
  )
}

import React, { useMemo, useState } from 'react'
import { Panel, Kpi, SectionNote } from '../ui/bits'
import { useStore } from '../store/store'
import { assess, shiftCalculation } from '../engine/exposure'
import {
  DOSE_FLOOR, NIOSH, OSHA, fmtDose, formatDuration, loudnessReference, standardOf, twaFromDose,
} from '../engine/acoustics'

const PPE_OPTIONS = [
  { db: 0, label: 'None' },
  { db: 5, label: 'Foam plugs (≈5 dB)' },
  { db: 10, label: 'Folded plugs (≈10 dB)' },
  { db: 15, label: 'Earmuffs (≈15 dB)' },
  { db: 20, label: 'Earmuffs + plugs (≈20 dB)' },
]

export default function ExposureSafety() {
  const zones = useStore((s) => s.zones)
  const workers = useStore((s) => s.workers)
  const zoneRt = useStore((s) => s.zoneRt)
  const stdIdx = useStore((s) => s.std)
  const setStandard = useStore((s) => s.setStandard)
  const updateWorker = useStore((s) => s.updateWorker)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const selectZone = useStore((s) => s.selectZone)
  const std = standardOf(stdIdx)

  const results = useMemo(
    () =>
      workers.map((w) => {
        const zone = zones.find((z) => z.id === w.zoneId)!
        const rt = zoneRt[w.zoneId]
        return { w, zone, rt, res: assess(w, zone, rt.online ? rt.db : 0, std) }
      }),
    [workers, zones, zoneRt, std],
  )

  const exceeded = results.filter((r) => r.res.risk === 'exceeded')
  const maxDose = results.reduce((a, r) => Math.max(a, r.res.projectedDose), 0)
  const maxTwa = results.reduce((a, r) => Math.max(a, r.res.twa), 0)

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Exposure &amp; Safety</h1>
          <p>
            Daily noise dose and 8-hour TWA for every person on the floor, computed from the zone
            they are assigned to. Zone levels are estimated from sensor readings; they are not
            personal dosimeter measurements.
          </p>
        </div>
        <div className="acts">
          <span className="chip">Standard</span>
          <div className="btn-group">
            <button className={`btn sm ${stdIdx === 0 ? 'on' : ''}`} onClick={() => setStandard(0)}>
              NIOSH 85 / 3 dB
            </button>
            <button className={`btn sm ${stdIdx === 1 ? 'on' : ''}`} onClick={() => setStandard(1)}>
              OSHA 90 / 5 dB
            </button>
          </div>
        </div>
      </div>

      <div className="banner" style={{ marginBottom: 12, borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)' }}>
        <span>◆</span>
        <span>
          Using <b>{std.name}</b>: criterion <b>{std.criterion} dBA</b>, exchange rate{' '}
          <b>{std.exchange} dB</b>. Dose below {DOSE_FLOOR} dB does not accumulate. The two
          standards are never blended — switching resets the session statistics.
        </span>
      </div>

      <div className="grid g-3" style={{ marginBottom: 12 }}>
        <Kpi label="Projected over-dose" value={exceeded.length} sub={`of ${workers.length} workers`} tone={exceeded.length ? 'bad' : 'ok'} />
        <Kpi label="Highest projected dose" value={maxDose.toFixed(0)} unit="%" sub={`over a full ${std.name} shift`} tone={maxDose >= 100 ? 'bad' : maxDose >= 50 ? 'warn' : 'ok'} />
        <Kpi label="Highest TWA" value={maxTwa ? maxTwa.toFixed(1) : '--'} unit="dB" sub="8-hour time-weighted average" />
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0, 1fr) 370px' }}>
        <div className="stack">
          <Panel title={<h2>Worker exposure</h2>} acts={<span className="chip">estimated from zone readings</span>} className="flush">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Worker</th><th>Zone</th><th className="num">Zone dB</th>
                    <th className="num">At ear</th><th className="num">Dose so far</th>
                    <th className="num">Projected</th><th className="num">TWA</th><th>Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ w, rt, res }) => (
                    <tr key={w.id}>
                      <td>
                        <b>{w.name}</b>
                        <div className="xs muted">{w.role} · {w.hoursElapsed.toFixed(1)}/{w.shiftHours} h</div>
                      </td>
                      <td className="click" style={{ color: 'var(--accent)' }} onClick={() => { selectZone(w.zoneId); setWorkspace('source') }}>
                        {zones.find((z) => z.id === w.zoneId)?.name}
                      </td>
                      <td className="num">{rt.online ? `${res.zoneDb.toFixed(1)}` : '—'}</td>
                      <td className="num"><b>{res.effectiveDb ? res.effectiveDb.toFixed(1) : '—'}</b></td>
                      <td className="num">{fmtDose(res.doseSoFar)}%</td>
                      <td className="num" style={{ color: res.projectedDose >= 100 ? 'var(--danger)' : res.projectedDose >= 50 ? 'var(--warn)' : 'inherit' }}>
                        {res.projectedDose.toFixed(0)}%
                      </td>
                      <td className="num">{res.twa ? res.twa.toFixed(1) : '—'}</td>
                      <td>
                        <span className={`badge ${res.risk === 'exceeded' ? 'bad' : res.risk === 'attention' ? 'warn' : 'ok'}`}>
                          {res.risk === 'exceeded' ? 'dose full' : res.risk === 'attention' ? 'review' : 'within limit'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title={<h2>Worker profile</h2>} acts={<span className="chip">adjust protection and time</span>} className="flush">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr><th>Worker</th><th>Hearing protection</th><th className="num">Hours in zone</th><th className="num">Shift</th><th>Note</th></tr>
                </thead>
                <tbody>
                  {results.map(({ w, res }) => (
                    <tr key={w.id}>
                      <td><b>{w.name}</b></td>
                      <td>
                        <select
                          style={{ width: 200 }}
                          value={w.ppeDb}
                          onChange={(e) => updateWorker(w.id, { ppeDb: Number(e.target.value) })}
                        >
                          {PPE_OPTIONS.map((o) => <option key={o.db} value={o.db}>{o.label}</option>)}
                        </select>
                      </td>
                      <td className="num">
                        <input
                          type="number" min={0} max={w.shiftHours} step={0.5} value={w.hoursElapsed}
                          style={{ width: 74, textAlign: 'right' }}
                          onChange={(e) => updateWorker(w.id, { hoursElapsed: Math.max(0, Math.min(w.shiftHours, Number(e.target.value))) })}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number" min={1} max={12} step={1} value={w.shiftHours}
                          style={{ width: 60, textAlign: 'right' }}
                          onChange={(e) => updateWorker(w.id, { shiftHours: Math.max(1, Math.min(12, Number(e.target.value))) })}
                        />
                      </td>
                      <td className="xs muted" style={{ whiteSpace: 'normal', minWidth: 220 }}>{res.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '0 13px 12px' }}>
              <SectionNote>
                Every row is an <b>estimate</b>: zone reading minus declared hearing protection. None
                of these people wears a personal dosimeter, so the platform never marks these as
                measured personal exposure.
              </SectionNote>
            </div>
          </Panel>
        </div>

        <div className="stack">
          <ShiftCalculator stdIdx={stdIdx} />
          <Panel title={<h2>How the numbers are produced</h2>}>
            <Formulae stdIdx={stdIdx} />
          </Panel>
        </div>
      </div>
    </>
  )
}

function ShiftCalculator({ stdIdx }: { stdIdx: 0 | 1 }) {
  const std = standardOf(stdIdx)
  const [level, setLevel] = useState(88)
  const [hours, setHours] = useState(8)
  const r = shiftCalculation(level, hours, std)

  return (
    <Panel title={<h2>Shift calculator</h2>} acts={<span className="chip">{std.name}</span>}>
      <div className="field">
        <div className="row between"><label>Continuous level</label><span className="val">{level} dB</span></div>
        <input type="range" min={70} max={115} value={level} onChange={(e) => setLevel(Number(e.target.value))} />
      </div>
      <div className="field" style={{ marginTop: 8 }}>
        <div className="row between"><label>Shift duration</label><span className="val">{hours} h</span></div>
        <input type="range" min={1} max={12} step={0.5} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
      </div>

      <div className="grid g-2" style={{ gap: 8, marginTop: 10 }}>
        <div className="kpi" style={{ padding: '8px 10px' }}>
          <div className="k-label">Dose delivered</div>
          <div className="k-value" style={{ fontSize: 22, color: r.wouldExceed ? 'var(--danger)' : 'var(--text)' }}>
            {r.dose < 1 ? r.dose.toFixed(2) : r.dose.toFixed(1)}<span className="unit">%</span>
          </div>
        </div>
        <div className="kpi" style={{ padding: '8px 10px' }}>
          <div className="k-label">Allowed at this level</div>
          <div className="k-value" style={{ fontSize: 22 }}>
            {level < DOSE_FLOOR ? 'unlimited' : formatDuration(r.allowed)}
          </div>
        </div>
      </div>

      <div style={{ marginTop: 8 }}>
        <SectionNote kind={r.wouldExceed ? 'warn' : 'est'}>
          {level < DOSE_FLOOR
            ? `Below ${DOSE_FLOOR} dB the ${std.name} dose does not accumulate, so there is no daily time limit at this level.`
            : r.wouldExceed
              ? `At ${level} dB the ${std.name} dose reaches 100% after ${formatDuration(r.allowed)} — this shift exceeds it.`
              : `At ${level} dB the ${std.name} dose reaches 100% after ${formatDuration(r.allowed)}; ${hours} h delivers ${r.dose.toFixed(1)}%.`}
        </SectionNote>
      </div>
    </Panel>
  )
}

function Formulae({ stdIdx }: { stdIdx: 0 | 1 }) {
  const std = standardOf(stdIdx)
  return (
    <div className="stack" style={{ gap: 8, fontSize: 12.5, color: 'var(--text-dim)' }}>
      <div>
        <div className="label">Allowed duration</div>
        <div className="mono" style={{ fontSize: 12 }}>T = 8 / 2^((L − {std.criterion}) / {std.exchange})</div>
        <div className="xs muted">hours of continuous exposure at level L</div>
      </div>
      <div>
        <div className="label">Daily dose</div>
        <div className="mono" style={{ fontSize: 12 }}>D = Σ (Δt / T) × 100</div>
        <div className="xs muted">accumulated only while L ≥ {DOSE_FLOOR} dB</div>
      </div>
      <div>
        <div className="label">8-hour TWA</div>
        <div className="mono" style={{ fontSize: 12 }}>
          TWA = {std.criterion} + ({std.exchange} / log₁₀2) × log₁₀(D / 100)
        </div>
        <div className="xs muted">example: D = 50% → {twaFromDose(50, std).toFixed(1)} dB</div>
      </div>
      <div className="divider" />
      <div>
        <div className="label">Reference levels</div>
        <div className="xs muted">
          85 dB ≈ {loudnessReference(85)} · 90 dB ≈ {loudnessReference(90)} · 100 dB ≈ {loudnessReference(100)}
        </div>
      </div>
      <SectionNote>
        Switching between {NIOSH.name} and {OSHA.name} resets the session statistics so the two
        standards are never applied to the same accumulated dose.
      </SectionNote>
    </div>
  )
}

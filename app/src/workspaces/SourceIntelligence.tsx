import React, { useMemo, useState } from 'react'
import { Panel, SectionNote, ConfidenceBar } from '../ui/bits'
import TrendChart, { Series } from '../ui/TrendChart'
import { trendReady, useStore } from '../store/store'
import { zoneColor } from '../ui/colors'
import { diagnose } from '../engine/diagnosis'
import { DOSE_FLOOR, formatDuration, loudnessReference, safeStaySeconds } from '../engine/acoustics'

export default function SourceIntelligence() {
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  const machines = useStore((s) => s.machines)
  const events = useStore((s) => s.events)
  const selectedZoneId = useStore((s) => s.selectedZoneId)
  const selectZone = useStore((s) => s.selectZone)
  const selectMachine = useStore((s) => s.selectMachine)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const [win, setWin] = useState(300)

  const zone = zones.find((z) => z.id === selectedZoneId)!
  const rt = zoneRt[zone.id]
  const zoneMachines = machines.filter((m) => m.zoneId === zone.id)
  const node = useStore.getState().nodes.find((n) => n.zoneId === zone.id)!
  const avg = rt.n > 0 ? rt.leq : rt.db

  const observation = useMemo(() => {
    const zoneEvents = events.filter((e) => e.zoneId === zone.id)
    return {
      zone,
      machines: zoneMachines,
      avg: rt.online ? avg : 0,
      peak: rt.peak,
      warningSeconds: rt.warningSeconds,
      dangerSeconds: rt.dangerSeconds,
      trend: rt.trend,
      events: zoneEvents,
      measured: rt.source === 'physical',
    }
  }, [zone, zoneMachines, rt, avg, events])

  const diag = rt.online ? diagnose(observation) : null

  const series: Series[] = [{
    id: zone.id, label: zone.name, color: zoneColor(zone.id, zones.map((z) => z.id)),
    points: rt.history, warn: node.warn, danger: node.danger,
  }]

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Source Intelligence</h1>
          <p>
            Turns one zone's observations into evidence-ranked probable causes. Each hypothesis
            shows the evidence that produced it. Once the likely source is clear, continue to{' '}
            <b>Preventive Measures</b> for controls, an effect estimate and verification.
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
          <button className="btn primary sm" onClick={() => setWorkspace('prevention')}>
            Preventive measures →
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
          {/* ---------------- A. observed condition ---------------- */}
          <Panel
            title={<h2>A · Observed condition</h2>}
            acts={
              <div className="btn-group">
                {[60, 300, 900].map((w) => (
                  <button key={w} className={`btn sm ${win === w ? 'on' : ''}`} onClick={() => setWin(w)}>
                    {w === 60 ? '1 min' : `${w / 60} min`}
                  </button>
                ))}
              </div>
            }
          >
            <div className="grid g-4" style={{ gap: 8 }}>
              <MiniStat label="Average (LAeq)" value={rt.online ? avg.toFixed(1) : '—'} unit="dB" big />
              <MiniStat label="Peak" value={rt.online ? rt.peak.toFixed(1) : '—'} unit="dB" big />
              <MiniStat
                label="Trend"
                value={!rt.online ? '—' : trendReady(rt) ? `${rt.trend > 0 ? '+' : ''}${rt.trend.toFixed(1)}` : 'building'}
                unit={rt.online && trendReady(rt) ? 'dB/h' : undefined}
              />
              <MiniStat label="Above warning" value={rt.online ? formatDuration(rt.warningSeconds + rt.dangerSeconds) : '—'} />
            </div>

            <div style={{ marginTop: 10 }}>
              <TrendChart series={series} windowSec={win} height={180} />
            </div>

            <div className="grid g-2" style={{ gap: 10, marginTop: 8 }}>
              <SectionNote>
                {rt.online ? (
                  <>
                    <b>{zone.name}</b> — {zone.description}
                    <br />
                    About as loud as <b>{loudnessReference(rt.db)}</b>.
                    {rt.db >= DOSE_FLOOR && (
                      <> Allowed continuous exposure at this level: <b>{formatDuration(safeStaySeconds(rt.db, { id: 0, name: 'NIOSH', criterion: 85, exchange: 3 }))}</b> (NIOSH).</>
                    )}
                  </>
                ) : 'No reading available for this zone.'}
              </SectionNote>
              <SectionNote kind="warn">
                <b>Frequency characteristics: not available.</b> One broadband level — no octave
                bands, no spectrum, no direction. Nothing about tonal or low-frequency content is
                invented.
              </SectionNote>
            </div>

            <div className="divider" />
            <span className="label">Machines in this zone</span>
            <div className="table-wrap" style={{ marginTop: 6 }}>
              <table className="data">
                <thead>
                  <tr><th>Machine</th><th>State</th><th className="num">Modelled emission</th><th className="num">Share of zone energy</th></tr>
                </thead>
                <tbody>
                  {zoneMachines.map((m) => {
                    const energy = zoneMachines.reduce((a, x) => a + (x.noise > 0 ? Math.pow(10, x.noise / 10) : 0), Math.pow(10, zone.background / 10))
                    const share = m.noise > 0 ? (Math.pow(10, m.noise / 10) / energy) * 100 : 0
                    return (
                      <tr key={m.id} className="click" onClick={() => { selectMachine(m.id); setWorkspace('network') }}>
                        <td><b>{m.name}</b></td>
                        <td><span className="badge">{m.state}</span></td>
                        <td className="num">{m.noise > 0 ? `${m.noise.toFixed(1)} dB` : '—'}</td>
                        <td className="num">{share.toFixed(0)}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="stack">
          {/* ---------------- B. probable sources ---------------- */}
          <Panel
            title={<h2>B · Probable noise sources</h2>}
            acts={
              diag && (
                <span className="chip">
                  {diag.rulesMatched} of {diag.rulesApplicable} applicable rules matched
                </span>
              )
            }
          >
            {!diag && <div className="empty">Restore the sensor to run the diagnostic engine.</div>}
            {diag && diag.hypotheses.length === 0 && (
              <div className="empty">
                No rule matched — the zone is at or near background with no abnormal pattern.
              </div>
            )}
            <div className="stack" style={{ gap: 10 }}>
              {diag?.hypotheses.map((h) => (
                <div key={h.id} style={{ border: '1px solid var(--line-soft)', borderRadius: 4, padding: '9px 11px' }}>
                  <div className="row between">
                    <div className="row tight">
                      <b>{h.title}</b>
                      <span className="badge">{h.confidence} evidence</span>
                    </div>
                    <div className="row tight">
                      <ConfidenceBar score={h.score} />
                      <span className="xs mono muted">{Math.round(h.score * 100)}%</span>
                    </div>
                  </div>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 17, fontSize: 12.5, color: 'var(--text-dim)' }}>
                    {h.why.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            {diag && (
              <>
                <div className="divider" />
                <SectionNote>
                  {diag.limitations.map((l, i) => <div key={i}>· {l}</div>)}
                </SectionNote>
              </>
            )}
            <div className="divider" />
            <div className="row between">
              <span className="xs muted">Know the likely cause? Pick the control that removes it.</span>
              <button className="btn primary sm" onClick={() => setWorkspace('prevention')}>
                Preventive measures →
              </button>
            </div>
          </Panel>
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

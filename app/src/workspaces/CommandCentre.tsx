import React, { useMemo, useState } from 'react'
import { Kpi, Panel, SeverityBadge, SourceTag, SectionNote } from '../ui/bits'
import TrendChart, { Series } from '../ui/TrendChart'
import { plantSummary, trendReady, useStore } from '../store/store'
import { SEVERITY, zoneColor } from '../ui/colors'
import { loudnessReference } from '../engine/acoustics'
import { diagnose } from '../engine/diagnosis'
import { recommendationsFor } from '../engine/recommendations'

const WINDOWS: [number, string][] = [[60, '1 min'], [300, '5 min'], [900, '15 min']]

const LEVEL_COLOR: Record<string, string> = {
  engineering: 'var(--accent)',
  administrative: 'var(--warn)',
  protection: 'var(--muted)',
}
const LEVEL_WORD: Record<string, string> = {
  engineering: 'engineering',
  administrative: 'admin',
  protection: 'PPE',
}

export default function CommandCentre() {
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  const events = useStore((s) => s.events)
  const nodes = useStore((s) => s.nodes)
  const machines = useStore((s) => s.machines)
  const deviceConnected = useStore((s) => s.deviceConnected)
  const deviceHint = useStore((s) => s.deviceHint)
  const deviceBase = useStore((s) => s.deviceBase)
  const lastDevice = useStore((s) => s.lastDevice)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const selectZone = useStore((s) => s.selectZone)
  const ackEvent = useStore((s) => s.ackEvent)
  const [win, setWin] = useState(300)

  const summary = useStore(plantSummary)
  const order = zones.map((z) => z.id)

  const series = useMemo<Series[]>(() => {
    const ranked = zones
      .filter((z) => zoneRt[z.id].online)
      .sort((a, b) => zoneRt[b.id].db - zoneRt[a.id].db)
      .slice(0, 5)
    return ranked.map((z) => {
      const node = nodes.find((n) => n.zoneId === z.id)!
      return {
        id: z.id,
        label: z.name,
        color: zoneColor(z.id, order),
        points: zoneRt[z.id].history,
        warn: node.warn,
        danger: node.danger,
      }
    })
  }, [zones, zoneRt, nodes, order])

  const statusTone = summary.danger.length ? 'bad' : summary.warning.length ? 'warn' : 'ok'
  const statusText = summary.danger.length
    ? `${summary.danger.length} zone${summary.danger.length > 1 ? 's' : ''} in danger`
    : summary.warning.length
      ? `${summary.warning.length} zone${summary.warning.length > 1 ? 's' : ''} in warning`
      : 'All monitored zones safe'

  const openIncidents = events.filter((e) => !e.tEnd).slice(0, 6)
  const loudestRt = summary.loudest
  const loudestZone = loudestRt ? zones.find((z) => z.id === loudestRt.id)! : null

  /* Preventive measures for the loudest zone — the whole point of monitoring. */
  const preventive = useMemo(() => {
    if (!loudestZone || !loudestRt || !loudestRt.online) return []
    const diag = diagnose({
      zone: loudestZone,
      machines: machines.filter((m) => m.zoneId === loudestZone.id),
      avg: loudestRt.n > 0 ? loudestRt.leq : loudestRt.db,
      peak: loudestRt.peak,
      warningSeconds: loudestRt.warningSeconds,
      dangerSeconds: loudestRt.dangerSeconds,
      trend: loudestRt.trend,
      events: events.filter((e) => e.zoneId === loudestZone.id),
      measured: loudestRt.source === 'physical',
    })
    const recs = recommendationsFor(diag.hypotheses)
    const top = recs.filter((r) => r.typicalDb > 0).slice(0, 3)
    return (top.length ? top : recs.slice(0, 3))
  }, [loudestZone, loudestRt, machines, events])

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Command Centre</h1>
          <p>
            Facility acoustic state, critical zones, incident stream and <b>preventive measures</b>{' '}
            for the loudest zone. Measurements from the assembly node are physical; every other
            zone is simulated.
          </p>
        </div>
        <div className="acts">
          <button className="btn" onClick={() => setWorkspace('network')}>Open Acoustic Network →</button>
        </div>
      </div>

      <div className="banner" style={{ marginBottom: 12, borderColor: `color-mix(in srgb, ${SEVERITY[summary.danger.length ? 'danger' : summary.warning.length ? 'warning' : 'safe']} 45%, transparent)` }}>
        <span style={{ fontSize: 15 }}>{summary.danger.length ? '■' : summary.warning.length ? '▲' : '●'}</span>
        <span>
          <b>{statusText}</b>
          {loudestZone && (
            <> · loudest is <b>{loudestZone.name}</b> at {loudestRt!.db.toFixed(1)} dB — {loudnessReference(loudestRt!.db)}</>
          )}
          {summary.workersAtRisk.length > 0 && <> · {summary.workersAtRisk.length} worker(s) at or above 85 dB</>}
        </span>
      </div>

      <div className="grid g-4" style={{ marginBottom: 12 }}>
        <Kpi
          label="Plant average"
          value={summary.avg ? summary.avg.toFixed(1) : '--'}
          unit="dB"
          sub="energy average of online zones"
          tone="accent"
        />
        <Kpi
          label="Highest level"
          value={loudestRt && loudestRt.online ? loudestRt.db.toFixed(1) : '--'}
          unit="dB"
          sub={loudestZone ? loudestZone.name : 'no online node'}
          tone={loudestRt && loudestRt.db >= 85 ? 'bad' : loudestRt && loudestRt.db >= 75 ? 'warn' : ''}
        />
        <Kpi
          label="Critical zones"
          value={`${summary.danger.length}/${zones.length}`}
          sub={`${summary.warning.length} more in warning`}
          tone={summary.danger.length ? 'bad' : summary.warning.length ? 'warn' : 'ok'}
        />
        <Kpi
          label="Physical sensor"
          value={`${summary.measured}/${summary.physicalNodes}`}
          sub={deviceConnected ? 'ESP32 streaming' : 'no device connected'}
          tone={deviceConnected ? 'ok' : 'warn'}
        />
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0, 1fr) 400px' }}>
        <div className="stack">
          <Panel
            title={<h2>Noise trend</h2>}
            acts={
              <div className="btn-group">
                {WINDOWS.map(([v, l]) => (
                  <button key={v} className={`btn sm ${win === v ? 'on' : ''}`} onClick={() => setWin(v)}>{l}</button>
                ))}
              </div>
            }
          >
            <TrendChart series={series} windowSec={win} height={230} />
            <div className="legend" style={{ marginTop: 6 }}>
              {series.map((s) => (
                <span className="it" key={s.id}>
                  <span className="sw" style={{ background: s.color }} />
                  {s.label}
                </span>
              ))}
              <span className="it muted">dashed = warning / danger threshold of the selected zone</span>
            </div>
          </Panel>

          <Panel
            title={<h2>Critical zones</h2>}
            acts={<button className="btn sm" onClick={() => setWorkspace('source')}>Analyse sources →</button>}
            className="flush"
          >
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Zone</th><th>Level</th><th>Status</th><th>Trend</th><th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {[...zones]
                    .sort((a, b) => {
                      const sa = { danger: 2, warning: 1, safe: 0 }
                      const d = sa[zoneRt[b.id].severity] - sa[zoneRt[a.id].severity]
                      return d || zoneRt[b.id].db - zoneRt[a.id].db
                    })
                    .map((z) => {
                      const rt = zoneRt[z.id]
                      return (
                        <tr key={z.id} className="click" onClick={() => { selectZone(z.id); setWorkspace('source') }}>
                          <td>
                            <b>{z.name}</b>
                            <span className="muted xs" style={{ marginLeft: 6 }}>{z.crew} crew</span>
                          </td>
                          <td className="num"><b>{rt.online ? rt.db.toFixed(1) : '—'}</b></td>
                          <td>{rt.online ? <SeverityBadge s={rt.severity} /> : <span className="badge"><span className="glyph">×</span> no reading</span>}</td>
                          <td
                            className="num"
                            title={rt.online && !trendReady(rt) ? 'Trend builds once 5 minutes of history are recorded' : undefined}
                            style={{ color: rt.online && trendReady(rt) && rt.trend > 1 ? 'var(--warn)' : rt.online && trendReady(rt) && rt.trend < -1 ? 'var(--ok)' : 'var(--muted)' }}
                          >
                            {!rt.online
                              ? '—'
                              : trendReady(rt)
                                ? `${rt.trend > 0 ? '+' : ''}${rt.trend.toFixed(1)} dB/h`
                                : <span className="xs">building</span>}
                          </td>
                          <td>
                            {rt.online
                              ? <SourceTag source={rt.source} />
                              : <span className="badge"><span className="glyph">×</span> offline</span>}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="stack cmd-side">
          <Panel
            title={<h2>Preventive measures</h2>}
            acts={
              loudestZone && loudestRt?.online ? (
                <button
                  className="btn sm"
                  onClick={() => { selectZone(loudestZone.id); setWorkspace('prevention') }}
                >
                  Preventive measures →
                </button>
              ) : undefined
            }
          >
            {!loudestZone || !loudestRt?.online ? (
              <div className="empty">No online zone to analyse.</div>
            ) : (
              <>
                <div className="xs muted" style={{ marginBottom: 8 }}>
                  Recommended controls for <b>{loudestZone.name}</b>, in the order of the hierarchy
                  of controls. Reductions marked <b>≈</b> are typical literature values — not
                  measurements of this plant.
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {preventive.map((r) => (
                    <div key={r.id} style={{ borderLeft: `3px solid ${LEVEL_COLOR[r.level]}`, paddingLeft: 9 }}>
                      <div className="row between">
                        <b style={{ fontSize: 12.5 }}>{r.action}</b>
                        <span className="badge cyan">
                          {r.typicalDb > 0 ? `≈ −${r.typicalDb} dB` : LEVEL_WORD[r.level]}
                        </span>
                      </div>
                      <div className="xs muted" style={{ marginTop: 2 }}>{r.detail}</div>
                    </div>
                  ))}
                </div>
                <div className="divider" />
                <div className="xs muted">
                  Engineering · administrative · PPE — full list, effect estimate and before/after
                  verification are in <b>Preventive Measures</b>.
                </div>
              </>
            )}
          </Panel>

          <Panel title={<h2>Physical sensor</h2>} acts={
            <span className={`chip ${deviceConnected ? 'ok' : 'bad'}`}>
              <span className="dot" />{deviceConnected ? 'connected' : 'offline'}
            </span>
          }>
            <div style={{ fontWeight: 650 }}>Assembly Node · SN-01</div>
            <div className="xs muted">ESP32 DevKit + MAX4466 · GPIO34</div>
            <div className="row" style={{ alignItems: 'baseline', gap: 6, marginTop: 8 }}>
              <span style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {lastDevice && deviceConnected ? lastDevice.db.toFixed(1) : '—'}
              </span>
              <span className="muted">dB live</span>
              {lastDevice && deviceConnected && (
                <span className="xs muted" style={{ marginLeft: 'auto' }}>device dose {lastDevice.dose.toFixed(1)} %</span>
              )}
            </div>
            <div className="xs muted" style={{ marginTop: 6 }}>
              {deviceBase ? `Address: ${deviceBase}/data` : 'No address configured.'}
            </div>
            <div className="xs muted">{deviceHint}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => setWorkspace('settings')}>Configure</button>
            </div>
            <div className="divider" />
            <SectionNote>
              Never fabricated: if the device is unreachable the assembly zone reports <b>no reading</b>.
            </SectionNote>
          </Panel>

          <Panel
            title={<h2>Recent incidents</h2>}
            acts={<button className="btn sm" onClick={() => setWorkspace('exposure')}>Exposure →</button>}
          >
            {openIncidents.length === 0 && events.length === 0 && (
              <div className="empty">No incidents recorded this session.</div>
            )}
            {openIncidents.length === 0 && events.length > 0 && (
              <div className="empty">All incidents acknowledged.</div>
            )}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {openIncidents.map((e) => {
                const z = zones.find((x) => x.id === e.zoneId)!
                return (
                  <li key={e.id} style={{ borderLeft: `3px solid ${SEVERITY[e.severity]}`, paddingLeft: 9 }}>
                    <div className="row between">
                      <b style={{ fontSize: 13 }}>{z.name}</b>
                      <button className="btn sm ghost" onClick={() => ackEvent(e.id)}>Ack</button>
                    </div>
                    <div className="xs muted">
                      {e.db.toFixed(1)} dB · limit {e.threshold} dB ·{' '}
                      {new Date(e.t).toLocaleTimeString()}
                    </div>
                    <div className="xs" style={{ color: 'var(--text-dim)' }}>
                      {e.context.length
                        ? 'Contributing: ' +
                          e.context
                            .map((c) => machines.find((m) => m.id === c.machineId)?.name ?? c.machineId)
                            .join(', ')
                        : 'No machine context recorded'}
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  )
}

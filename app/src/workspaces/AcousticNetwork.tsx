import React, { useMemo, useState } from 'react'
import FactoryScene from '../three/FactoryScene'
import { Panel, NodeKindBadge, SeverityBadge, SourceTag, SectionNote, Kpi } from '../ui/bits'
import TrendChart, { Series } from '../ui/TrendChart'
import { trendReady, useStore } from '../store/store'
import { zoneColor } from '../ui/colors'
import { MachineState } from '../model/types'
import { formatDuration, fmtDose, loudnessReference } from '../engine/acoustics'

const STATE_LABEL: Record<MachineState, string> = {
  off: 'Off', normal: 'Normal', high: 'High load', abnormal: 'Abnormal', emergency: 'Emergency',
}

export default function AcousticNetwork() {
  const nodes = useStore((s) => s.nodes)
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  const selectedNode = useStore((s) => s.selectedNode)
  const selectedMachine = useStore((s) => s.selectedMachine)
  const selectNode = useStore((s) => s.selectNode)
  const selectMachine = useStore((s) => s.selectMachine)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const selectZone = useStore((s) => s.selectZone)
  const order = zones.map((z) => z.id)

  const online = nodes.filter((n) => n.status === 'online').length
  // Provenance of the data, not of the hardware slot (see NodeKindBadge).
  const deviceLive = useStore((s) => s.deviceConnected && s.mode === 'live' && !s.demo)
  const hwLive = nodes.filter((n) => n.kind === 'physical' && n.live).length
  const glyph = (n: { kind: string }) =>
    n.kind === 'physical' && deviceLive ? 'H' : 'S'

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Acoustic Network</h1>
          <p>
            Spatial model of the plant with the sensor network overlaid. Hardware nodes are tagged
            <b> H</b>, simulated nodes <b>S</b>, failed nodes <b>×</b> — never colour alone.
            The heat map is an inverse-distance-weighting estimate between sensor points.
          </p>
        </div>
        <div className="acts">
          <span className="chip cyan"><span className="dot" />{online}/{nodes.length} nodes reporting</span>
          <span className="chip"><span className="dot" />{hwLive} hardware live</span>
        </div>
      </div>

      <div className="net">
        <div>
          <div className="scene">
            <FactoryScene />
            <LayerControls />
            <Legend />
          </div>

          <div className="node-strip">
            {nodes.map((n) => {
              const rt = zoneRt[n.zoneId]
              const off = n.status === 'offline'
              return (
                <button
                  key={n.id}
                  className={`node-chip ${selectedNode === n.id ? 'on' : ''}`}
                  onClick={() => selectNode(n.id)}
                >
                  <span className="badge" style={{ padding: '0 4px' }}>
                    {glyph(n)}
                  </span>
                  <b className="mono xs">{n.id}</b>
                  <span className="zone">{zones.find((z) => z.id === n.zoneId)?.name}</span>
                  <span
                    className="db"
                    style={{ color: off ? 'var(--muted)' : rt.severity === 'danger' ? 'var(--danger)' : rt.severity === 'warning' ? 'var(--warn)' : 'var(--text)' }}
                  >
                    {off ? '×' : rt.db.toFixed(1)}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <aside className="stack" style={{ overflow: 'auto' }}>
          {selectedNode ? (
            <NodeDetail id={selectedNode} onClose={() => selectNode(null)} />
          ) : selectedMachine ? (
            <MachineDetail id={selectedMachine} onClose={() => selectMachine(null)} />
          ) : (
            <NetworkOverview onOpenNode={(id) => selectNode(id)} onOpenZone={(id) => { selectZone(id); setWorkspace('source') }} />
          )}
        </aside>
      </div>
    </>
  )
}

/* ----------------------------- layer controls ----------------------------- */

function LayerControls() {
  const layers = useStore((s) => s.layers)
  const toggle = useStore((s) => s.toggleLayer)
  const heat = useStore((s) => s.heat)
  const toggleHeat = useStore((s) => s.toggleHeat)
  const items: [keyof typeof layers, string][] = [
    ['heat', 'Noise heat map'],
    ['sensors', 'Sensor nodes'],
    ['machines', 'Machines'],
    ['labels', 'Node labels'],
  ]
  return (
    <>
      <div className="scene-tools">
        <div className="tool-card">
          <span className="label">Layers</span>
          <div className="layers">
            {items.map(([k, label]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={k === 'heat' ? heat && layers.heat : layers[k]}
                  onChange={() => (k === 'heat' ? toggleHeat() : toggle(k))}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>
      {heat && layers.heat && (
        <div className="scene-tools bottom">
          <div className="tool-card">
            <span className="label">Estimated level (dB)</span>
            <div className="heat-legend">
              <span>55</span>
              <span className="ramp" />
              <span>95</span>
            </div>
            <div className="xs muted" style={{ marginTop: 6 }}>
              IDW estimate between sensor points · simplified free-field model
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Legend() {
  return (
    <div className="scene-legend">
      <span className="it"><span className="g h">H</span> Hardware node (ESP32)</span>
      <span className="it"><span className="g s">S</span> Simulated node</span>
      <span className="it"><span className="g o">×</span> Offline</span>
      <span className="it"><span className="sw" style={{ width: 10, height: 10, borderRadius: 2, background: '#35b877' }} /> Safe</span>
      <span className="it"><span className="sw" style={{ width: 10, height: 10, borderRadius: 2, background: '#e8a317' }} /> Warning</span>
      <span className="it"><span className="sw" style={{ width: 10, height: 10, borderRadius: 2, background: '#e5484d' }} /> Danger</span>
    </div>
  )
}

/* -------------------------------- overview -------------------------------- */

function NetworkOverview({ onOpenNode, onOpenZone }: { onOpenNode: (id: string) => void; onOpenZone: (id: string) => void }) {
  const nodes = useStore((s) => s.nodes)
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  return (
    <>
      <Panel title={<h2>Sensor nodes</h2>} className="flush">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th>Node</th><th className="num">dB</th><th>Kind</th><th>State</th></tr>
            </thead>
            <tbody>
              {nodes.map((n) => {
                const rt = zoneRt[n.zoneId]
                const off = n.status === 'offline'
                return (
                  <tr key={n.id} className="click" onClick={() => onOpenNode(n.id)}>
                    <td>
                      <b className="mono xs">{n.id}</b>
                      <div className="xs muted">{zones.find((z) => z.id === n.zoneId)?.name}</div>
                    </td>
                    <td className="num"><b>{off ? '—' : rt.db.toFixed(1)}</b></td>
                    <td><NodeKindBadge node={n} live={n.live} /></td>
                    <td>{off ? <span className="badge">no signal</span> : <SeverityBadge s={rt.severity} />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={<h2>What the heat map is</h2>}>
        <SectionNote>
          The map interpolates the six sensor readings with inverse-distance weighting
          (power 2, 3 m smoothing) in the energy domain, then converts back to decibels.
          It is an <b>estimate between measurement points</b>: walls, absorption, directivity
          and flanking paths are not modelled, so accuracy falls with distance from the
          nearest node. Faded cells are further from every sensor.
        </SectionNote>
        <div className="divider" />
        <div className="row between">
          <span className="small muted">Click a node or a machine in the model</span>
          <button className="btn sm" onClick={() => onOpenZone('machining')}>Zone analysis →</button>
        </div>
      </Panel>
    </>
  )
}

/* ------------------------------- node detail ------------------------------ */

function NodeDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const node = useStore((s) => s.nodes.find((n) => n.id === id)!)
  const zones = useStore((s) => s.zones)
  const rt = useStore((s) => s.zoneRt[node.zoneId])
  const toggleNodeFailure = useStore((s) => s.toggleNodeFailure)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const selectZone = useStore((s) => s.selectZone)
  const [win, setWin] = useState(300)

  const zone = zones.find((z) => z.id === node.zoneId)!
  const series = useMemo<Series[]>(
    () => [{
      id: node.id, label: node.id, color: zoneColor(node.zoneId, zones.map((z) => z.id)),
      points: node.history, warn: node.warn, danger: node.danger,
    }],
    [node, zones],
  )

  const off = node.status === 'offline'
  const demo = useStore((s) => s.demo)
  const mode = useStore((s) => s.mode)
  // Provenance of the data (see NodeKindBadge): a physical slot fed by the
  // model is not hardware data.
  const hwNode = node.kind === 'physical' && !demo && mode === 'live'

  return (
    <Panel
      title={
        <div>
          <h2>{node.id} · {zone.name}</h2>
          <div className="xs muted">{node.name}</div>
        </div>
      }
      acts={<button className="btn sm ghost" onClick={onClose}>✕</button>}
    >
      <div className="row between" style={{ marginBottom: 8 }}>
        <div className="row tight">
          <NodeKindBadge node={node} live={node.live} />
          {off ? <span className="badge">no signal</span> : <SeverityBadge s={rt.severity} />}
        </div>
        {!off && <SourceTag source={rt.source === 'physical' ? 'physical' : 'simulated'} />}
      </div>

      <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 40, fontWeight: 750, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
          {off ? '—' : rt.db.toFixed(1)}
        </span>
        <span className="muted">dB</span>
        <span className="small muted" style={{ marginLeft: 'auto' }}>
          {off ? 'no reading' : `as loud as ${loudnessReference(rt.db)}`}
        </span>
      </div>

      <div className="grid g-2" style={{ gap: 8, marginTop: 10 }}>
        <Stat label="Zone LAeq" value={off ? '—' : `${rt.leq.toFixed(1)} dB`} />
        <Stat label="Peak" value={off ? '—' : `${rt.peak.toFixed(1)} dB`} />
        <Stat label="Trend" value={off ? '—' : trendReady(rt) ? `${rt.trend > 0 ? '+' : ''}${rt.trend.toFixed(1)} dB/h` : 'building'} />
        <Stat label="Daily dose" value={`${fmtDose(rt.dose)} %`} />
        <Stat label="Above warning" value={off ? '—' : formatDuration(rt.warningSeconds + rt.dangerSeconds)} />
        <Stat label="Crew in zone" value={`${zone.crew}`} />
      </div>

      <div className="divider" />
      <div className="row between" style={{ marginBottom: 6 }}>
        <span className="label">Level history</span>
        <div className="btn-group">
          {[60, 300, 900].map((w) => (
            <button key={w} className={`btn sm ${win === w ? 'on' : ''}`} onClick={() => setWin(w)}>
              {w === 60 ? '1 min' : w === 300 ? '5 min' : '15 min'}
            </button>
          ))}
        </div>
      </div>
      <TrendChart series={series} windowSec={win} height={150} yMin={35} />

      {node.device && node.live && (
        <>
          <div className="divider" />
          <span className="label">Reported by the device</span>
          <div className="grid g-3" style={{ gap: 8, marginTop: 6 }}>
            <Stat label="Device LAeq" value={`${node.device.leq.toFixed(1)} dB`} />
            <Stat label="Device TWA" value={`${node.device.twa.toFixed(1)} dB`} />
            <Stat label="Device dose" value={`${node.device.dose.toFixed(1)} %`} />
          </div>
          <div className="xs muted" style={{ marginTop: 6 }}>
            Firmware counts samples n = {node.device.n}, calibration offset {node.device.cal} dB,
            standard {node.device.std === 0 ? 'NIOSH' : 'OSHA'}.
          </div>
        </>
      )}

      <div className="divider" />
      <div className="row">
        <button className="btn sm" onClick={() => { selectZone(node.zoneId); setWorkspace('source') }}>
          Analyse this zone →
        </button>
        {node.kind === 'virtual' && (
          <button className="btn sm" onClick={() => toggleNodeFailure(node.id)}>
            {off ? 'Restore node' : 'Simulate node failure'}
          </button>
        )}
      </div>
      <div style={{ marginTop: 10 }}>
        <SectionNote kind={hwNode ? 'est' : 'warn'}>
          {hwNode
            ? 'This node is fed by the ESP32 + MAX4466. If the device is unreachable the platform shows no reading rather than a simulated value.'
            : demo || mode !== 'live'
              ? 'Simulated measurement produced by the plant model for this zone. No device is answering, so this value is model output — not a physical reading.'
              : 'Simulated measurement produced by the plant model for this zone. It is not a physical reading.'}
        </SectionNote>
      </div>
    </Panel>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi" style={{ padding: '7px 9px' }}>
      <div className="k-label">{label}</div>
      <div className="k-value" style={{ fontSize: 16 }}>{value}</div>
    </div>
  )
}

/* ------------------------------ machine detail ---------------------------- */

function MachineDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const m = useStore((s) => s.machines.find((x) => x.id === id)!)
  const zones = useStore((s) => s.zones)
  const machines = useStore((s) => s.machines)
  const setState = useStore((s) => s.setMachineState)
  const setIntensity = useStore((s) => s.setMachineIntensity)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const selectZone = useStore((s) => s.selectZone)

  const zone = zones.find((z) => z.id === m.zoneId)!
  const zoneEnergy = machines
    .filter((x) => x.zoneId === m.zoneId && x.noise > 0)
    .reduce((a, x) => a + Math.pow(10, x.noise / 10), Math.pow(10, zone.background / 10))
  const share = m.noise > 0 ? (Math.pow(10, m.noise / 10) / zoneEnergy) * 100 : 0

  return (
    <Panel
      title={<div><h2>{m.name}</h2><div className="xs muted">{zone.name} · machine model</div></div>}
      acts={<button className="btn sm ghost" onClick={onClose}>✕</button>}
    >
      <div className="row between">
        <span className="badge">{STATE_LABEL[m.state]}</span>
        <span className="small muted">emitting <b>{m.noise.toFixed(1)} dB</b> · {share.toFixed(0)}% of zone energy</span>
      </div>

      <div className="divider" />
      <span className="label">Operating state</span>
      <div className="row tight" style={{ margin: '6px 0 10px' }}>
        {(Object.keys(STATE_LABEL) as MachineState[]).map((st) => (
          <button
            key={st}
            className={`btn sm ${m.state === st ? 'on' : ''}`}
            onClick={() => setState(m.id, st)}
          >
            {STATE_LABEL[st]}
          </button>
        ))}
      </div>

      <div className="field">
        <div className="row between">
          <label>Operating intensity</label>
          <span className="val">{Math.round(m.intensity * 100)}%</span>
        </div>
        <input
          type="range" min={0} max={100} value={Math.round(m.intensity * 100)}
          onChange={(e) => setIntensity(m.id, +e.target.value / 100)}
        />
      </div>

      <div className="grid g-2" style={{ gap: 8, marginTop: 10 }}>
        <Stat label="Nominal at full load" value={`${m.baseDb} dB`} />
        <Stat label="Zone background" value={`${zone.background} dB`} />
      </div>

      <div className="divider" />
      <div className="row">
        <button className="btn sm" onClick={() => { selectZone(m.zoneId); setWorkspace('source') }}>
          Source intelligence →
        </button>
        <button className="btn sm" onClick={() => setWorkspace('lab')}>Control in Lab →</button>
      </div>

      <div style={{ marginTop: 10 }}>
        <SectionNote>
          The machine's emitted level is a model output (exponential smoothing toward the
          selected state), not a measurement. Zone and sensor values are computed from it and
          labelled as simulated wherever they appear.
        </SectionNote>
      </div>
    </Panel>
  )
}

import React, { useMemo } from 'react'
import { Panel, Kpi, SectionNote } from '../ui/bits'
import TrendChart, { Series } from '../ui/TrendChart'
import { useStore } from '../store/store'
import { zoneColor } from '../ui/colors'
import { SCENARIOS, ScenarioId } from '../adapters/simulation'
import { MachineState } from '../model/types'
import { leq as leqOf } from '../engine/acoustics'

const STATES: MachineState[] = ['off', 'normal', 'high', 'abnormal', 'emergency']
const STATE_LABEL: Record<MachineState, string> = {
  off: 'Off', normal: 'Normal', high: 'High', abnormal: 'Abnormal', emergency: 'Emergency',
}

export default function EngineeringLab() {
  const machines = useStore((s) => s.machines)
  const zones = useStore((s) => s.zones)
  const zoneRt = useStore((s) => s.zoneRt)
  const sim = useStore((s) => s.sim)
  const setSim = useStore((s) => s.setSim)
  const applyScenario = useStore((s) => s.applyScenario)
  const setMachineState = useStore((s) => s.setMachineState)
  const setMachineIntensity = useStore((s) => s.setMachineIntensity)
  const setMachineFault = useStore((s) => s.setMachineFault)
  const toggleMachine = useStore((s) => s.toggleMachine)
  const mode = useStore((s) => s.mode)
  const deviceConnected = useStore((s) => s.deviceConnected)

  const onlineZones = zones.filter((z) => zoneRt[z.id].online)
  const avg = onlineZones.length ? leqOf(onlineZones.map((z) => zoneRt[z.id].db)) : 0
  const loudest = onlineZones.reduce<(typeof zones)[number] | null>(
    (a, z) => (!a || zoneRt[z.id].db > zoneRt[a.id].db ? z : a), null,
  )

  const series: Series[] = useMemo(
    () => zones.map((z) => ({
      id: z.id, label: z.name, color: zoneColor(z.id, zones.map((x) => x.id)), points: zoneRt[z.id].history,
    })),
    [zones, zoneRt],
  )

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Engineering Lab</h1>
          <p>
            A controllable factory simulation for demonstrating cause and effect. Set a scenario,
            change one machine's state or intensity, and watch how the zones respond. The physical
            ESP32 path stays independent and is never simulated here.
          </p>
        </div>
        <div className="acts">
          <span className={`chip ${mode === 'live' && deviceConnected ? 'ok' : 'warn'}`}>
            <span className="dot" />
            physical acquisition {mode === 'live' && deviceConnected ? 'active' : 'not connected'}
          </span>
        </div>
      </div>

      <Panel
        title={<h2>Factory simulation</h2>}
        acts={
          <div className="row tight">
            <div className="btn-group">
              {([0.5, 1, 2] as const).map((v) => (
                <button key={v} className={`btn sm ${sim.speed === v ? 'on' : ''}`} onClick={() => setSim({ speed: v })}>
                  {v}×
                </button>
              ))}
            </div>
            <button className="btn sm" onClick={() => setSim({ running: !sim.running })}>
              {sim.running ? '⏸ Pause' : '▶ Resume'}
            </button>
            <button
              className="btn sm"
              onClick={() => {
                applyScenario('normal')
                setSim({ running: true, scenario: 'normal' })
                useStore.getState().resetStats()
              }}
            >
              ↺ Reset
            </button>
          </div>
        }
      >
        <div className="grid g-3" style={{ gap: 8, marginBottom: 10 }}>
          <Kpi label="Plant average" value={avg ? avg.toFixed(1) : '--'} unit="dB" sub={`${onlineZones.length} zones reporting`} tone="accent" />
          <Kpi label="Loudest zone" value={loudest ? zoneRt[loudest.id].db.toFixed(1) : '--'} unit="dB" sub={loudest?.name ?? '—'} />
          <Kpi label="Simulation speed" value={`${sim.speed}×`} sub={sim.running ? 'running' : 'paused'} />
        </div>

        <div className="row" style={{ marginBottom: 8 }}>
          <span className="label" style={{ marginRight: 4 }}>Scenario</span>
          <div className="btn-group">
            {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => (
              <button key={id} className={`btn sm ${sim.scenario === id ? 'on' : ''}`} onClick={() => applyScenario(id)}>
                {SCENARIOS[id].label}
              </button>
            ))}
          </div>
          <span className="xs muted" style={{ marginLeft: 'auto' }}>{SCENARIOS[sim.scenario].hint}</span>
        </div>

        <TrendChart series={series} windowSec={300} height={170} />
        <div className="legend" style={{ marginTop: 4 }}>
          {series.map((s) => (
            <span className="it" key={s.id}><span className="sw" style={{ background: s.color }} />{s.label}</span>
          ))}
        </div>

        <div className="divider" />
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Machine</th><th>State</th><th style={{ width: 180 }}>Intensity</th>
                <th className="num">Emission</th><th>Control</th>
              </tr>
            </thead>
            <tbody>
              {machines.filter((m) => m.kind !== 'rack').map((m) => {
                const zone = zones.find((z) => z.id === m.zoneId)!
                const fault = m.state === 'abnormal' || m.state === 'emergency'
                return (
                  <tr key={m.id}>
                    <td>
                      <b>{m.name}</b>
                      <div className="xs muted">{zone.name}</div>
                    </td>
                    <td>
                      <select
                        style={{ width: 118 }}
                        value={m.state}
                        onChange={(e) => setMachineState(m.id, e.target.value as MachineState)}
                      >
                        {STATES.map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        type="range" min={0} max={100} value={Math.round(m.intensity * 100)}
                        onChange={(e) => setMachineIntensity(m.id, Number(e.target.value) / 100)}
                      />
                    </td>
                    <td className="num"><b>{m.noise > 0 ? m.noise.toFixed(1) : '—'}</b> dB</td>
                    <td>
                      <div className="row tight">
                        <button className="btn sm" onClick={() => toggleMachine(m.id)}>
                          {m.state === 'off' ? 'Start' : 'Stop'}
                        </button>
                        <button className={`btn sm ${fault ? 'danger' : ''}`} onClick={() => setMachineFault(m.id, !fault)}>
                          {fault ? 'Restore' : 'Simulate fault'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 10 }}>
          <SectionNote>
            Levels move by exponential smoothing toward the selected state — no random jumps.
            Speed controls the model clock only; the physical ESP32 acquisition path is
            completely independent and is never accelerated or smoothed.
          </SectionNote>
        </div>
      </Panel>
    </>
  )
}

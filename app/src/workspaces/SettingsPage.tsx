import React, { useState } from 'react'
import { Panel, SectionNote, Kpi } from '../ui/bits'
import { useStore } from '../store/store'
import { normaliseBase } from '../adapters/esp32'

export default function SettingsPage() {
  const deviceBase = useStore((s) => s.deviceBase)
  const setDeviceBase = useStore((s) => s.setDeviceBase)
  const deviceConnected = useStore((s) => s.deviceConnected)
  const deviceHint = useStore((s) => s.deviceHint)
  const lastDevice = useStore((s) => s.lastDevice)
  const sendDeviceSettings = useStore((s) => s.sendDeviceSettings)
  const resetDeviceStats = useStore((s) => s.resetDeviceStats)
  const nodes = useStore((s) => s.nodes)
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const std = useStore((s) => s.std)
  const setStandard = useStore((s) => s.setStandard)
  const theme = useStore((s) => s.theme)
  const toggleTheme = useStore((s) => s.toggleTheme)
  const demo = useStore((s) => s.demo)

  const physical = nodes.find((n) => n.kind === 'physical')!
  const dev = lastDevice

  const [addr, setAddr] = useState(() => localStorage.getItem('acoustiq.device') ?? '')
  const [warn, setWarn] = useState(physical.warn)
  const [danger, setDanger] = useState(physical.danger)
  const [cal, setCal] = useState(dev?.cal ?? 35)
  const [mute, setMute] = useState(dev?.mute ?? false)

  const saveAddress = () => {
    setDeviceBase(addr)
  }

  const push = (patch: Parameters<typeof sendDeviceSettings>[0]) => sendDeviceSettings(patch)

  return (
    <>
      <div className="page-head">
        <div className="txt">
          <h1>Settings</h1>
          <p>Device connection, exposure standard, display and session options.</p>
        </div>
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0, 1fr) 400px' }}>
        <div className="stack">
          <Panel title={<h2>ESP32 device</h2>} acts={
            <span className={`chip ${deviceConnected ? 'ok' : 'bad'}`}>
              <span className="dot" />{deviceConnected ? 'connected' : 'not connected'}
            </span>
          }>
            <div className="field">
              <label>Device address</label>
              <div className="row">
                <input
                  type="text" value={addr} placeholder="192.168.1.50 or noisemonitor.local"
                  onChange={(e) => setAddr(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveAddress()}
                />
                <button className="btn primary" onClick={saveAddress}>Save</button>
              </div>
              <div className="xs muted">
                Leave blank when this page is served by the ESP32 itself. The platform calls
                <span className="mono"> GET {normaliseBase(addr) || '<address>'}/data</span> and
                writes settings through <span className="mono">/set</span> — the same contract the
                firmware exposes, unchanged.
              </div>
            </div>

            <div className="divider" />
            <div className="row between">
              <span className="small">{deviceHint}</span>
              <span className="xs muted mono">{deviceBase ? `${deviceBase}/data` : '—'}</span>
            </div>

            <div className="divider" />
            <span className="label">Device settings (written to flash on the ESP32)</span>
            <div className="grid g-2" style={{ gap: 12, marginTop: 8 }}>
              <div className="field">
                <div className="row between"><label>Warning threshold</label><span className="val">{warn} dB</span></div>
                <input type="range" min={40} max={110} value={warn}
                  onChange={(e) => setWarn(Number(e.target.value))}
                  onPointerUp={() => push({ warn })} />
              </div>
              <div className="field">
                <div className="row between"><label>Danger threshold</label><span className="val">{danger} dB</span></div>
                <input type="range" min={50} max={120} value={danger}
                  onChange={(e) => setDanger(Number(e.target.value))}
                  onPointerUp={() => push({ danger: Math.max(danger, warn + 1) })} />
              </div>
              <div className="field">
                <div className="row between"><label>Calibration offset</label><span className="val">{cal} dB</span></div>
                <input type="range" min={-20} max={80} step={0.5} value={cal}
                  onChange={(e) => setCal(Number(e.target.value))}
                  onPointerUp={() => push({ cal })} />
              </div>
              <div className="field">
                <div className="row between"><label>Buzzer</label><span className="val">{mute ? 'muted' : 'on'}</span></div>
                <label className="check" style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={mute}
                    onChange={(e) => { setMute(e.target.checked); push({ mute: e.target.checked ? 1 : 0 }) }} />
                  Mute the device buzzer
                </label>
              </div>
            </div>

            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => { push({ warn, danger, cal, mute: mute ? 1 : 0 }) }}>
                Apply to device
              </button>
              <button className="btn danger" onClick={resetDeviceStats}>Reset device statistics</button>
            </div>

            {dev && (
              <>
                <div className="divider" />
                <div className="grid g-4" style={{ gap: 8 }}>
                  <Kpi label="Device level" value={dev.db.toFixed(1)} unit="dB" tone="accent" />
                  <Kpi label="Device dose" value={dev.dose.toFixed(1)} unit="%" />
                  <Kpi label="Device peak" value={dev.peak.toFixed(1)} unit="dB" />
                  <Kpi label="Samples" value={dev.n} sub="since boot" />
                </div>
              </>
            )}
            <div style={{ marginTop: 10 }}>
              <SectionNote kind="warn">
                An HTTPS deployment (Netlify) cannot read a plain-http ESP32 on your LAN — browsers
                block mixed content. Open the platform from the device's own address, or from
                <span className="mono"> localhost</span> on the same Wi-Fi network, to see live
                hardware data. Everywhere else the assembly node correctly reports
                <b> no reading</b> instead of a simulated value.
              </SectionNote>
            </div>
          </Panel>

          <Panel title={<h2>Session</h2>} acts={demo && <span className="chip warn">demo mode active</span>}>
            <div className="grid g-2" style={{ gap: 14 }}>
              <div className="field">
                <label>Data source mode</label>
                <div className="btn-group" style={{ marginTop: 4 }}>
                  <button className={`btn sm ${mode === 'live' && !demo ? 'on' : ''}`} onClick={() => setMode('live')}>Live (hardware)</button>
                  <button className={`btn sm ${mode === 'sim' || demo ? 'on' : ''}`} onClick={() => setMode('sim')}>Simulation</button>
                </div>
                <div className="xs muted" style={{ marginTop: 5 }}>
                  Live keeps the assembly zone physical-only. Simulation makes every zone,
                  including assembly, simulated and labelled as such.
                </div>
              </div>

              <div className="field">
                <label>Exposure standard</label>
                <div className="btn-group" style={{ marginTop: 4 }}>
                  <button className={`btn sm ${std === 0 ? 'on' : ''}`} onClick={() => setStandard(0)}>NIOSH 85 / 3 dB</button>
                  <button className={`btn sm ${std === 1 ? 'on' : ''}`} onClick={() => setStandard(1)}>OSHA 90 / 5 dB</button>
                </div>
                <div className="xs muted" style={{ marginTop: 5 }}>
                  Applied to every dose and TWA in the platform and pushed to the device.
                </div>
              </div>

              <div className="field">
                <label>Display theme</label>
                <div className="btn-group" style={{ marginTop: 4 }}>
                  <button className={`btn sm ${theme === 'dark' ? 'on' : ''}`} onClick={() => theme !== 'dark' && toggleTheme()}>Dark</button>
                  <button className={`btn sm ${theme === 'light' ? 'on' : ''}`} onClick={() => theme !== 'light' && toggleTheme()}>Light</button>
                </div>
              </div>
            </div>

            <div className="divider" />
            <div className="row">
              <a className="btn sm" href="#/command">Command Centre</a>
              <a className="btn sm" href="#/network">Acoustic Network</a>
              <a className="btn sm" href="#/lab">Engineering Lab</a>
            </div>
            {demo && (
              <div style={{ marginTop: 10 }}>
                <SectionNote>
                  Opened with <span className="mono">?demo</span> — the hardware node is presented
                  as simulated because no device answered. Remove the query parameter to return to
                  hardware mode.
                </SectionNote>
              </div>
            )}
          </Panel>
        </div>

        <div className="stack">
          <Panel title={<h2>About this platform</h2>}>
            <div className="stack" style={{ gap: 9, fontSize: 12.5, color: 'var(--text-dim)' }}>
              <div><b>ACOUSTIQ</b> — Industrial Acoustic Intelligence Platform</div>
              <div>
                Five workspaces, one data store. Every reading carries its provenance
                (<span className="badge cyan"><span className="glyph">H</span> hardware</span>
                <span className="badge" style={{ marginLeft: 6 }}><span className="glyph">S</span> simulated</span>
                <span className="badge warn" style={{ marginLeft: 6 }}><span className="glyph">≈</span> estimated</span>
                ) so a model output can never be read as a measurement.
              </div>
              <div className="divider" />
              <div className="label">Physics</div>
              <div>
                Energy-domain averaging for LAeq, NIOSH/OSHA dose and TWA, inverse-distance
                weighting for the spatial field, exponential smoothing for the simulation,
                and a transparent rule-based diagnostic engine that always shows its evidence.
              </div>
              <div className="divider" />
              <div className="label">Hardware</div>
              <div>
                ESP32 DevKit V1 with a MAX4466 microphone on GPIO34, LEDs on 16/17/18 and a
                buzzer on 19. Firmware endpoints <span className="mono">/data</span>,
                <span className="mono"> /set</span> and <span className="mono"> /reset</span>
                with CORS are unchanged.
              </div>
              <div className="divider" />
              <div className="label">Team</div>
              <div>Sudhanva Rao C A · Vinayak Basavaraj Hokrani · Vaishnavi Walikar · Yashaswini</div>
              <div className="xs muted">BEST subject PBL · RV College of Engineering, Bengaluru</div>
            </div>
          </Panel>

          <Panel title={<h2>Keyboard</h2>}>
            <div className="stack" style={{ gap: 6, fontSize: 12.5 }}>
              <div className="row between"><span>Exit presentation mode</span><span className="mono xs">Esc</span></div>
              <div className="row between"><span>Navigate workspaces</span><span className="mono xs">#/command · #/network · #/source · #/prevention · #/exposure · #/lab</span></div>
              <div className="row between"><span>Preview without hardware</span><span className="mono xs">?demo</span></div>
            </div>
          </Panel>
        </div>
      </div>
    </>
  )
}

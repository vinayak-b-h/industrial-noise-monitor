import React, { useEffect } from 'react'
import { TICK_MS } from './adapters/simulation'
import { useStore } from './store/store'
import { WorkspaceId } from './model/types'
import CommandCentre from './workspaces/CommandCentre'
import AcousticNetwork from './workspaces/AcousticNetwork'
import SourceIntelligence from './workspaces/SourceIntelligence'
import PreventiveMeasures from './workspaces/PreventiveMeasures'
import ExposureSafety from './workspaces/ExposureSafety'
import EngineeringLab from './workspaces/EngineeringLab'
import SettingsPage from './workspaces/SettingsPage'

const NAV: { id: WorkspaceId; label: string; hint: string }[] = [
  { id: 'command', label: 'Command Centre', hint: 'Facility state at a glance' },
  { id: 'network', label: 'Acoustic Network', hint: 'Spatial factory and sensor network' },
  { id: 'source', label: 'Source Intelligence', hint: 'Probable causes and their evidence' },
  { id: 'prevention', label: 'Preventive Measures', hint: 'Hierarchy of controls, estimate and verification' },
  { id: 'exposure', label: 'Exposure & Safety', hint: 'Occupational dose assessment' },
  { id: 'lab', label: 'Engineering Lab', hint: 'Controllable factory simulation' },
]

const fromHash = (): WorkspaceId => {
  const h = (location.hash || '').replace(/^#\/?/, '')
  if (h === 'settings') return 'settings'
  return (NAV.find((n) => n.id === h)?.id ?? 'command') as WorkspaceId
}

export default function App() {
  const workspace = useStore((s) => s.workspace)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const theme = useStore((s) => s.theme)
  const presentation = useStore((s) => s.presentation)
  const mode = useStore((s) => s.mode)
  const demo = useStore((s) => s.demo)
  const deviceConnected = useStore((s) => s.deviceConnected)
  const deviceHint = useStore((s) => s.deviceHint)
  const std = useStore((s) => s.std)
  const tick = useStore((s) => s.tick)
  const toggleTheme = useStore((s) => s.toggleTheme)
  const setPresentation = useStore((s) => s.setPresentation)
  const setMode = useStore((s) => s.setMode)

  /* single driver for the whole application — one timer, no leaks */
  useEffect(() => {
    const id = window.setInterval(() => useStore.getState().tick(), TICK_MS)
    return () => window.clearInterval(id)
  }, [])

  /* theme */
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  /* hash routing */
  useEffect(() => {
    const onHash = () => setWorkspace(fromHash())
    window.addEventListener('hashchange', onHash)
    if (!location.hash) location.replace('#/command')
    else setWorkspace(fromHash())
    return () => window.removeEventListener('hashchange', onHash)
  }, [setWorkspace])

  useEffect(() => {
    if (location.hash.replace(/^#\/?/, '') !== workspace) location.hash = `/${workspace}`
  }, [workspace])

  /* presentation mode exits on Escape */
  useEffect(() => {
    if (!presentation) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresentation(false)
    }
    window.addEventListener('keydown', onKey)
    document.documentElement.requestFullscreen?.().catch(() => {})
    return () => {
      window.removeEventListener('keydown', onKey)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [presentation, setPresentation])

  const page = () => {
    switch (workspace) {
      case 'command': return <CommandCentre />
      case 'network': return <AcousticNetwork />
      case 'source': return <SourceIntelligence />
      case 'prevention': return <PreventiveMeasures />
      case 'exposure': return <ExposureSafety />
      case 'lab': return <EngineeringLab />
      case 'settings': return <SettingsPage />
    }
  }

  const modeChip =
    demo ? <span className="chip warn"><span className="dot" />Demo — all values simulated</span>
    : mode === 'sim' ? <span className="chip cyan"><span className="dot" />Simulation mode</span>
    : deviceConnected ? <span className="chip ok"><span className="dot" />ESP32 live</span>
    : <span className="chip warn" title={deviceHint}><span className="dot" />ESP32 offline</span>

  return (
    <div className="shell">
      {!presentation && (
        <aside className="sidebar">
          <div className="brand">
            <div className="mark">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                <path d="M1 10h3l2-6 3 12 3-9 2 3h5" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              ACOUSTIQ
            </div>
            <div className="sub">Industrial acoustic intelligence</div>
          </div>

          <nav className="nav" aria-label="Workspaces">
            {NAV.map((n, i) => (
              <button
                key={n.id}
                className={`nav-item ${workspace === n.id ? 'on' : ''} ${n.id === 'prevention' ? 'key' : ''}`}
                title={n.hint}
                onClick={() => setWorkspace(n.id)}
              >
                <span className="idx">{i + 1}</span>
                {n.label}
                {n.id === 'command' && <IncidentCount />}
              </button>
            ))}
          </nav>

          <div className="nav-foot">
            <button
              className={`nav-item ${workspace === 'settings' ? 'on' : ''}`}
              onClick={() => setWorkspace('settings')}
            >
              <span className="idx">⚙</span> Settings
            </button>
            <button className="nav-item" onClick={() => setPresentation(true)}>
              <span className="idx">▶</span> Presentation mode
            </button>
            <button className="nav-item" onClick={toggleTheme}>
              <span className="idx">{theme === 'dark' ? '☾' : '☀'}</span>
              {theme === 'dark' ? 'Dark' : 'Light'} theme
            </button>
          </div>
        </aside>
      )}

      <div className="content">
        <header className="topbar">
          {presentation && (
            <strong style={{ letterSpacing: '.1em' }}>ACOUSTIQ</strong>
          )}
          <strong style={{ fontSize: 13.5 }}>Precision Components Plant · Line 2</strong>
          {!demo && (
            <div className="btn-group">
              <button
                className={`btn sm ${mode === 'live' ? 'on' : ''}`}
                title="Read the physical ESP32 node; other zones stay simulated"
                onClick={() => setMode('live')}
              >
                Live
              </button>
              <button
                className={`btn sm ${mode === 'sim' ? 'on' : ''}`}
                title="Every zone, including the assembly line, is simulated"
                onClick={() => setMode('sim')}
              >
                Simulation
              </button>
            </div>
          )}
          {modeChip}
          <span className="chip" title="Exposure standard used for every dose calculation">
            {std === 0 ? 'NIOSH 85 / 3 dB' : 'OSHA 90 / 5 dB'}
          </span>
          <span className="spacer" />
          <NodeCount />
          <Clock />
          {presentation && (
            <button className="btn sm" onClick={() => setPresentation(false)}>Exit · Esc</button>
          )}
        </header>

        <main className={`workspace ${workspace === 'network' ? 'wide' : ''}`}>{page()}</main>
      </div>
    </div>
  )
}

/** Incident count for the nav badge — isolated so it alone re-renders at 10 Hz. */
function IncidentCount() {
  const n = useStore((s) => s.events.reduce((a, e) => a + (e.acknowledged ? 0 : 1), 0))
  if (!n) return null
  return (
    <span className="badge" style={{ marginLeft: 'auto', background: 'var(--danger)', color: '#fff', border: 0 }}>
      {n}
    </span>
  )
}

function NodeCount() {
  const total = useStore((s) => s.nodes.length)
  const online = useStore((s) => s.nodes.reduce((a, n) => a + (n.status === 'online' ? 1 : 0), 0))
  return <span className="chip">{online}/{total} nodes online</span>
}

function Clock() {
  const [t, setT] = React.useState(() => new Date().toLocaleTimeString())
  React.useEffect(() => {
    const id = window.setInterval(() => setT(new Date().toLocaleTimeString()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return <span className="chip mono">{t}</span>
}

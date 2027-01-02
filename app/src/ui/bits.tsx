import React from 'react'
import type { Severity, SensorNode } from '../model/types'
import { useStore } from '../store/store'

export const Panel: React.FC<{
  title?: React.ReactNode
  acts?: React.ReactNode
  className?: string
  bodyClass?: string
  children: React.ReactNode
}> = ({ title, acts, className = '', bodyClass = '', children }) => (
  <section className={`panel ${className}`}>
    {(title || acts) && (
      <header className="panel-head">
        {typeof title === 'string' ? <h2>{title}</h2> : title}
        {acts && <div className="acts">{acts}</div>}
      </header>
    )}
    <div className={`panel-body ${bodyClass}`}>{children}</div>
  </section>
)

export const Kpi: React.FC<{
  label: string
  value: React.ReactNode
  unit?: string
  sub?: string
  tone?: '' | 'accent' | 'ok' | 'warn' | 'bad'
}> = ({ label, value, unit, sub, tone = '' }) => (
  <div className={`kpi ${tone}`}>
    <div className="k-label">{label}</div>
    <div className="k-value">
      {value}
      {unit && <span className="unit">{unit}</span>}
    </div>
    {sub && <div className="k-sub">{sub}</div>}
  </div>
)

export const SEV_CLASS: Record<Severity, string> = { safe: 'ok', warning: 'warn', danger: 'bad' }
export const SEV_COLOR: Record<Severity, string> = {
  safe: 'var(--ok)', warning: 'var(--warn)', danger: 'var(--danger)',
}

export const SeverityBadge: React.FC<{ s: Severity }> = ({ s }) => (
  <span className={`badge ${SEV_CLASS[s]}`}>
    {s === 'safe' ? '●' : s === 'warning' ? '▲' : '■'} {s}
  </span>
)

/**
 * Physical / virtual / offline identity — glyph + word, never colour alone.
 *   [H] hardware   [S] simulated   [×] no signal
 *
 * The badge describes the provenance of the DATA, not of the hardware slot:
 * in demo or simulation mode the physical node is fed by the model, so it is
 * labelled simulated — a device must never be implied where none is answering.
 */
export const NodeKindBadge: React.FC<{ node: SensorNode; live?: boolean }> = ({ node, live }) => {
  const demo = useStore((s) => s.demo)
  const mode = useStore((s) => s.mode)

  if (node.status === 'offline') {
    return <span className="badge"><span className="glyph">×</span> offline</span>
  }

  const fromDevice = node.kind === 'physical' && !demo && mode === 'live'

  return fromDevice ? (
    <span className="badge cyan" title="Real ESP32 + MAX4466 measurement">
      <span className="glyph">H</span> {live ? 'hardware live' : 'hardware'}
    </span>
  ) : (
    <span className="badge" title="Software-generated measurement">
      <span className="glyph">S</span> simulated
    </span>
  )
}

export const SourceTag: React.FC<{ source: 'physical' | 'simulated' | 'estimated' }> = ({ source }) =>
  source === 'physical' ? (
    <span className="badge cyan"><span className="glyph">H</span> measured</span>
  ) : source === 'estimated' ? (
    <span className="badge warn"><span className="glyph">≈</span> estimated</span>
  ) : (
    <span className="badge"><span className="glyph">S</span> simulated</span>
  )

/** Compact inline trend line, 70x20. */
export const Spark: React.FC<{ points: number[]; color?: string }> = ({ points, color = 'var(--accent)' }) => {
  if (points.length < 2) return <svg width="70" height="20" aria-hidden />
  const lo = Math.min(...points, 40)
  const hi = Math.max(...points, lo + 5)
  const pts = points
    .map((v, i) => `${((i / (points.length - 1)) * 70).toFixed(1)},${(18 - ((v - lo) / (hi - lo)) * 16).toFixed(1)}`)
    .join(' ')
  return (
    <svg width="70" height="20" viewBox="0 0 70 20" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  )
}

export const ConfidenceBar: React.FC<{ score: number }> = ({ score }) => (
  <div className="meter" style={{ width: 90 }}>
    <i
      style={{
        width: `${Math.round(score * 100)}%`,
        background: score >= 0.66 ? 'var(--warn)' : score >= 0.4 ? 'var(--accent)' : 'var(--muted)',
      }}
    />
  </div>
)

export const SectionNote: React.FC<{ kind?: 'est' | 'warn'; children: React.ReactNode }> = ({
  kind = 'est', children,
}) => <div className={`note ${kind}`}>{children}</div>

import React, { useEffect, useRef, useState } from 'react'
import type { Sample } from '../model/types'

export interface Series {
  id: string
  label: string
  color: string
  points: Sample[]
  warn?: number
  danger?: number
}

interface Props {
  series: Series[]
  windowSec: number
  height?: number
  paused?: boolean
  yMin?: number
  yMax?: number
}

const CSS = () => getComputedStyle(document.documentElement)

/**
 * Multi-series level-over-time chart.
 * Drawn on canvas at device pixel ratio; hover gives an exact readout.
 */
export default function TrendChart({ series, windowSec, height = 240, paused = false, yMin = 35, yMax }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [hoverX, setHoverX] = useState<number | null>(null)
  const [readout, setReadout] = useState<string>('')

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let raf = 0

    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      const ctx = canvas.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const styles = CSS()
      const muted = styles.getPropertyValue('--muted').trim() || '#7d90a5'
      const line = styles.getPropertyValue('--line-soft').trim() || '#1a2634'

      const now = paused ? Date.now() : Date.now()
      const t0 = now - windowSec * 1000
      const L = 36, R = 10, T = 8, B = 20
      const pw = w - L - R, ph = h - T - B

      let peak = yMax ?? 0
      if (!yMax) {
        for (const s of series) for (const p of s.points) if (p.t >= t0 && p.db > peak) peak = p.db
        peak = Math.max(100, Math.ceil((peak + 6) / 10) * 10)
      }
      const lo = yMin, hi = peak
      const Y = (v: number) => T + ph * (1 - (v - lo) / (hi - lo))
      const X = (t: number) => L + (pw * (t - t0)) / (windowSec * 1000)

      ctx.font = '10.5px "Segoe UI", system-ui'
      ctx.lineWidth = 1
      for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) {
        ctx.strokeStyle = line
        ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke()
        ctx.fillStyle = muted
        ctx.fillText(String(v), 6, Y(v) + 3.5)
      }
      for (let i = 0; i <= 4; i++) {
        const sec = Math.round(windowSec * (1 - i / 4))
        ctx.fillStyle = muted
        const label = i === 4 ? 'now' : sec >= 60 ? `-${Math.round(sec / 60)}m` : `-${sec}s`
        ctx.fillText(label, L + (pw * i) / 4 - (i === 4 ? 22 : 16), h - 6)
      }

      // threshold guides from the first series that declares them
      for (const s of series) {
        if (s.warn) {
          ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(232,163,23,.75)'
          ctx.beginPath(); ctx.moveTo(L, Y(s.warn)); ctx.lineTo(w - R, Y(s.warn)); ctx.stroke()
        }
        if (s.danger) {
          ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(229,72,77,.75)'
          ctx.beginPath(); ctx.moveTo(L, Y(s.danger)); ctx.lineTo(w - R, Y(s.danger)); ctx.stroke()
        }
        ctx.setLineDash([])
        break
      }

      for (const s of series) {
        const pts = s.points.filter((p) => p.t >= t0 - 1000 && p.t <= now)
        if (pts.length < 2) continue
        ctx.strokeStyle = s.color
        ctx.lineWidth = s.id === series[0].id ? 2 : 1.4
        ctx.lineJoin = 'round'
        ctx.beginPath()
        pts.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.db)) : ctx.moveTo(X(p.t), Y(p.db))))
        ctx.stroke()
      }

      if (hoverX !== null) {
        const t = t0 + ((hoverX - L) / pw) * windowSec * 1000
        ctx.strokeStyle = muted
        ctx.setLineDash([2, 3])
        ctx.beginPath(); ctx.moveTo(hoverX, T); ctx.lineTo(hoverX, T + ph); ctx.stroke()
        ctx.setLineDash([])
        const parts: string[] = []
        for (const s of series) {
          const pts = s.points.filter((p) => p.t >= t0 && p.t <= now)
          if (!pts.length) continue
          let best = pts[0]
          for (const p of pts) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p
          ctx.fillStyle = s.color
          ctx.beginPath(); ctx.arc(X(best.t), Y(best.db), 3.2, 0, Math.PI * 2); ctx.fill()
          parts.push(`${s.label} ${best.db.toFixed(1)} dB`)
        }
        setReadout(parts.join('  ·  '))
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [series, windowSec, paused, hoverX, yMin, yMax])

  return (
    <div style={{ position: 'relative' }}>
      <canvas
        ref={ref}
        style={{ width: '100%', height, display: 'block', cursor: 'crosshair' }}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          setHoverX(e.clientX - b.left)
        }}
        onPointerLeave={() => { setHoverX(null); setReadout('') }}
      />
      <div className="xs muted" style={{ minHeight: 15, marginTop: 4 }}>
        {readout || 'Hover the chart for an exact reading.'}
      </div>
    </div>
  )
}

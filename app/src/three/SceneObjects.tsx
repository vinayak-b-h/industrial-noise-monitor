import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Html } from '@react-three/drei'
import { useStore } from '../store/store'
import { SensorNode } from '../model/types'
import { FLOOR } from '../model/factory'
import { computeHeatmap, heatColor } from '../engine/idw'

/* ------------------------------------------------------------------ */
/* Heat map — IDW interpolation rendered as a texture over the floor    */
/* ------------------------------------------------------------------ */

export function HeatPlane() {
  const heat = useStore((s) => s.heat)
  const layers = useStore((s) => s.layers.heat)
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(null)
  const dataRef = useRef<ImageData | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const W = 80, H = 48 // 0.5 m cells

  useEffect(() => {
    const c = document.createElement('canvas')
    c.width = W; c.height = H
    canvasRef.current = c
    dataRef.current = c.getContext('2d')!.createImageData(W, H)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    setTex(t)

    const id = window.setInterval(() => {
      const s = useStore.getState()
      const cells = computeHeatmap(s.nodes, FLOOR.width, FLOOR.depth, FLOOR.width / W)
      const img = dataRef.current!
      // start fully transparent
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 0
      for (const p of cells) {
        const cx = Math.min(W - 1, Math.floor(p.x / (FLOOR.width / W)))
        const cy = Math.min(H - 1, Math.floor(p.z / (FLOOR.depth / H)))
        const [r, g, b] = heatColor(p.db)
        const i = (cy * W + cx) * 4
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b
        // fade where the estimate is far from every sensor (low confidence)
        const conf = Math.max(0, Math.min(1, 1 - (p.nearest - 3) / 12))
        img.data[i + 3] = Math.round(90 + conf * 130)
      }
      canvasRef.current!.getContext('2d')!.putImageData(img, 0, 0)
      t.needsUpdate = true
    }, 500)
    return () => window.clearInterval(id)
  }, [])

  if (!heat || !layers || !tex) return null
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[FLOOR.width / 2, 0.02, FLOOR.depth / 2]} receiveShadow>
      <planeGeometry args={[FLOOR.width, FLOOR.depth]} />
      <meshBasicMaterial map={tex} transparent opacity={0.62} depthWrite={false} />
    </mesh>
  )
}

/* ------------------------------------------------------------------ */
/* Sensor node — pole, head, severity ring and a readable label         */
/* ------------------------------------------------------------------ */

export function SensorMarker({ node, onSelect, selected }: {
  node: SensorNode
  onSelect: (id: string) => void
  selected: boolean
}) {
  const zoneRt = useStore((s) => s.zoneRt[node.zoneId])
  const labels = useStore((s) => s.layers.labels)
  const demo = useStore((s) => s.demo)
  const mode = useStore((s) => s.mode)
  // Provenance of the data: in demo/simulation mode the physical node is fed
  // by the model, so its tag says S — never H for a number no device produced.
  const hw = node.kind === 'physical' && !demo && mode === 'live'
  const [x, y, z] = node.position
  const offline = node.status === 'offline'
  const sev: 'safe' | 'warning' | 'danger' = offline ? 'safe' : zoneRt.severity
  const color = offline ? '#7d90a5' : sev === 'danger' ? '#e5484d' : sev === 'warning' ? '#e8a317' : '#35b877'

  return (
    <group
      position={[x, 0, z]}
      onClick={(e) => { e.stopPropagation(); onSelect(node.id) }}
      onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { document.body.style.cursor = 'auto' }}
    >
      {/* pole */}
      <mesh position={[0, y / 2, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.07, y, 10]} />
        <meshStandardMaterial color="#3c4a5c" roughness={0.7} metalness={0.4} />
      </mesh>
      {/* head */}
      <mesh position={[0, y + 0.16, 0]} castShadow>
        <boxGeometry args={[0.3, 0.34, 0.24]} />
        <meshStandardMaterial color="#22303f" roughness={0.5} metalness={0.4} />
      </mesh>
      {/* microphone */}
      <mesh position={[0, y + 0.4, 0]}>
        <sphereGeometry args={[0.09, 12, 12]} />
        <meshStandardMaterial color="#0d141c" roughness={0.35} metalness={0.6} />
      </mesh>
      {/* status ring — pulsing when the node is reporting */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.5, 0.66, 36]} />
        <meshBasicMaterial color={color} transparent opacity={offline ? 0.35 : 0.95} side={THREE.DoubleSide} />
      </mesh>
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.8, 0.9, 40]} />
          <meshBasicMaterial color="#2ec5e0" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
      {labels && (
        <HtmlTag x={0} y={y + 0.95} z={0} selected={selected}>
          <div className={`sensor-tag ${offline ? 'off' : sev}`}>
            <div className="t-row">
              <b>{node.id}</b>
              <span className={`kind ${hw ? 'kind-kind-physical' : ''}`}>{hw ? 'H' : 'S'}</span>
              {offline && <span className="kind kind-off">×</span>}
            </div>
            <div className="t-db">{offline ? 'no signal' : `${zoneRt.db.toFixed(1)} dB`}</div>
            <div className="t-zone">{zoneName(node.zoneId)}</div>
          </div>
        </HtmlTag>
      )}
    </group>
  )
}

const zoneName = (id: string) => {
  const z = useStore.getState().zones.find((x) => x.id === id)
  return z ? z.name : id
}

/** Thin wrapper around drei Html so the tag markup stays in one place. */
function HtmlTag({ x, y, z, selected, children }: {
  x: number; y: number; z: number; selected: boolean; children: React.ReactNode
}) {
  return (
    <Html position={[x, y, z]} center zIndexRange={[30, 10]} style={{ pointerEvents: 'none' }}>
      <div style={{ transform: selected ? 'scale(1.06)' : 'none', transition: 'transform .15s' }}>
        {children}
      </div>
    </Html>
  )
}

/* ------------------------------------------------------------------ */
/* Workers — simple figures so the exposure workspace has a face         */
/* ------------------------------------------------------------------ */

/* (worker figures removed: they read as clutter in the plant model —
   exposure is presented as numbers in the Exposure & Safety workspace) */

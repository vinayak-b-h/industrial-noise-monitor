import React from 'react'
import * as THREE from 'three'
import { Machine, MachineState } from '../model/types'
import { MATERIAL } from './scene'

const BEACON: Record<MachineState, string> = {
  off: '#5b6775', normal: '#35b877', high: '#e8a317', abnormal: '#e5484d', emergency: '#e5484d',
}

interface Props {
  machine: Machine
  selected: boolean
  onSelect: (id: string) => void
}

/**
 * One machine, built from simple industrial primitives.
 * Every machine carries a state beacon so operating condition is readable
 * from the model itself, not only from a table.
 */
export default function MachineMesh({ machine: m, selected, onSelect }: Props) {
  const [w, h, d] = m.size
  const body = <meshStandardMaterial {...MATERIAL.machineBody} />
  const dark = <meshStandardMaterial {...MATERIAL.machineDark} />
  const light = <meshStandardMaterial {...MATERIAL.machineLight} />

  const box = (
    size: [number, number, number],
    pos: [number, number, number],
    mat: React.ReactNode,
    key?: string,
  ) => (
    <mesh key={key} position={pos} castShadow receiveShadow>
      <boxGeometry args={size} />
      {mat}
    </mesh>
  )

  const cyl = (
    r: number, len: number, pos: [number, number, number],
    rot: [number, number, number], mat: React.ReactNode, key?: string,
  ) => (
    <mesh key={key} position={pos} rotation={rot} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, len, 18]} />
      {mat}
    </mesh>
  )

  const kind = m.kind
  const parts: React.ReactNode[] = []

  if (kind === 'cnc') {
    parts.push(
      box([w, h * 0.8, d], [0, h * 0.4, 0], body, 'b'),
      box([w * 0.96, h * 0.2, d * 0.96], [0, h * 0.9, 0], dark, 't'),
      box([w * 0.6, h * 0.4, 0.06], [0, h * 0.45, d / 2 + 0.01], <meshStandardMaterial {...MATERIAL.glass} />, 'w'),
      box([0.1, h * 0.5, 0.08], [w * 0.36, h * 0.4, d / 2 + 0.02], dark, 'h'),
    )
  } else if (kind === 'press') {
    parts.push(
      box([w, h * 0.35, d], [0, h * 0.175, 0], dark, 'b'),
      box([w * 0.16, h * 0.5, d * 0.9], [-w * 0.4, h * 0.6, 0], body, 'c1'),
      box([w * 0.16, h * 0.5, d * 0.9], [w * 0.4, h * 0.6, 0], body, 'c2'),
      box([w, h * 0.18, d], [0, h * 0.92, 0], body, 'crown'),
      box([w * 0.4, h * 0.16, d * 0.5], [0, h * 0.68, 0], <meshStandardMaterial {...MATERIAL.safety} />, 'ram'),
    )
  } else if (kind === 'grinder') {
    parts.push(
      box([w, h * 0.5, d], [0, h * 0.25, 0], body, 'b'),
      box([w * 0.8, h * 0.3, d * 0.8], [0, h * 0.65, 0], light, 'u'),
      cyl(w * 0.3, 0.12, [w * 0.2, h * 0.62, d * 0.35], [Math.PI / 2, 0, 0], <meshStandardMaterial {...MATERIAL.machineLight} />, 'wheel'),
      box([w * 0.9, 0.06, 0.5], [0, h * 0.52, -d * 0.3], dark, 'bed'),
    )
  } else if (kind === 'drill') {
    parts.push(
      cyl(w * 0.42, 0.14, [0, 0.07, 0], [0, 0, 0], dark, 'base'),
      cyl(w * 0.16, h * 0.8, [0, h * 0.4, -d * 0.15], [0, 0, 0], body, 'col'),
      box([w * 0.7, 0.1, d * 0.5], [0, h * 0.4, d * 0.15], light, 'table'),
      box([w * 0.5, h * 0.24, d * 0.55], [0, h * 0.82, 0], body, 'head'),
      cyl(0.05, h * 0.2, [0, h * 0.6, 0], [0, 0, 0], <meshStandardMaterial {...MATERIAL.machineLight} />, 'chuck'),
    )
  } else if (kind === 'compressor') {
    parts.push(
      box([w, h * 0.55, d], [0, h * 0.275, 0], body, 'b'),
      cyl(w * 0.28, w * 0.9, [0, h * 0.72, 0], [0, 0, Math.PI / 2], light, 'tank'),
      cyl(0.07, h * 0.5, [w * 0.42, h * 0.3, d * 0.3], [0, 0, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'pipe'),
      box([w * 0.9, 0.08, d * 0.2], [0, h * 0.56, -d * 0.35], dark, 'rail'),
    )
  } else if (kind === 'dryer') {
    parts.push(
      box([w, h, d], [0, h / 2, 0], body, 'b'),
      ...[0, 1, 2].map((i) =>
        box([w * 0.9, 0.05, 0.08], [0, h * (0.3 + i * 0.2), d / 2 + 0.03], light, `f${i}`)),
      cyl(0.06, h * 0.9, [-w / 2 - 0.05, h * 0.5, 0], [0, 0, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'line'),
    )
  } else if (kind === 'bench') {
    parts.push(
      box([w, 0.09, d], [0, h, 0], light, 'top'),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
        box([0.09, h, 0.09], [sx * (w / 2 - 0.12), h / 2, sz * (d / 2 - 0.1)], dark, `l${i}`)),
      box([w * 0.5, 0.05, d * 0.6], [-w * 0.15, h + 0.07, 0], <meshStandardMaterial {...MATERIAL.safety} />, 'mat'),
    )
  } else if (kind === 'robot') {
    parts.push(
      cyl(w * 0.3, 0.2, [0, 0.1, 0], [0, 0, 0], dark, 'base'),
      cyl(w * 0.14, h * 0.5, [0, h * 0.3, 0], [0, 0, 0], body, 'turret'),
      box([w * 0.7, 0.18, 0.22], [w * 0.2, h * 0.6, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'arm1'),
      box([0.5, 0.15, 0.18], [w * 0.48, h * 0.78, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'arm2'),
      box([0.9, 0.05, 0.9], [0, 0.03, 0], <meshStandardMaterial {...MATERIAL.safety} />, 'cell'),
    )
  } else if (kind === 'sealer') {
    parts.push(
      box([w, h * 0.4, d], [0, h * 0.2, 0], dark, 'b'),
      box([w, 0.1, d * 0.9], [0, h * 0.5, 0], light, 'belt'),
      box([0.12, h * 0.5, 0.12], [-w * 0.4, h * 0.7, -d * 0.35], body, 'p1'),
      box([0.12, h * 0.5, 0.12], [w * 0.4, h * 0.7, -d * 0.35], body, 'p2'),
      box([w, 0.14, 0.14], [0, h * 0.95, -d * 0.35], body, 'top'),
      box([w * 0.5, h * 0.2, d * 0.3], [0, h * 0.8, -d * 0.35], <meshStandardMaterial {...MATERIAL.accent} />, 'head'),
    )
  } else if (kind === 'labeler') {
    parts.push(
      box([w, h * 0.7, d], [0, h * 0.35, 0], body, 'b'),
      cyl(w * 0.24, 0.1, [0, h * 0.85, 0], [Math.PI / 2, 0, 0], <meshStandardMaterial {...MATERIAL.safety} />, 'spool'),
      box([w * 0.9, 0.06, d * 0.3], [0, h * 0.72, d * 0.3], light, 'arm'),
    )
  } else if (kind === 'strapper') {
    parts.push(
      box([w, h * 0.75, d], [0, h * 0.375, 0], body, 'b'),
      cyl(w * 0.3, 0.16, [0, h * 0.9, 0], [0, 0, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'coil'),
      box([w * 1.05, 0.08, d * 1.05], [0, h * 0.78, 0], dark, 'plate'),
    )
  } else if (kind === 'conveyor') {
    const n = Math.max(6, Math.round(w / 0.8))
    parts.push(
      box([w, 0.16, d * 0.7], [0, h * 0.6, 0], body, 'frame'),
      ...Array.from({ length: n }, (_, i) =>
        cyl(0.07, d * 0.66, [-w / 2 + (i + 0.5) * (w / n), h * 0.7, 0], [Math.PI / 2, 0, 0], light, `r${i}`)),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
        box([0.1, h * 0.6, 0.1], [sx * (w / 2 - 0.3), h * 0.3, sz * d * 0.28], dark, `lg${i}`)),
      box([w, 0.05, 0.12], [0, h * 0.9, -d * 0.32], <meshStandardMaterial {...MATERIAL.safety} />, 'rail'),
    )
  } else if (kind === 'palletiser') {
    parts.push(
      box([w, 0.3, d], [0, 0.15, 0], dark, 'b'),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
        box([0.14, h, 0.14], [sx * (w / 2 - 0.15), h / 2 + 0.3, sz * (d / 2 - 0.15)], body, `p${i}`)),
      box([w, 0.16, d], [0, h + 0.3, 0], light, 'plat'),
      box([w * 0.7, h * 0.2, d * 0.7], [0, h * 0.75, 0], <meshStandardMaterial {...MATERIAL.accent} />, 'guard'),
    )
  } else if (kind === 'forklift') {
    parts.push(
      box([w * 0.6, h * 0.35, d], [-w * 0.1, h * 0.35, 0], <meshStandardMaterial {...MATERIAL.safety} />, 'body'),
      box([w * 0.3, h * 0.3, d * 0.85], [-w * 0.3, h * 0.65, 0], dark, 'counter'),
      box([0.09, h * 0.75, 0.09], [w * 0.36, h * 0.5, -d * 0.3], dark, 'm1'),
      box([0.09, h * 0.75, 0.09], [w * 0.36, h * 0.5, d * 0.3], dark, 'm2'),
      box([0.5, 0.06, 0.1], [w * 0.5, 0.1, -d * 0.16], <meshStandardMaterial {...MACHINE_LIGHT_SAFE} />, 'f1'),
      box([0.5, 0.06, 0.1], [w * 0.5, 0.1, d * 0.16], <meshStandardMaterial {...MACHINE_LIGHT_SAFE} />, 'f2'),
      box([w * 0.34, 0.08, d * 0.8], [-w * 0.1, h * 0.85, 0], body, 'roof'),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
        cyl(0.22, 0.16, [sx * w * 0.24, 0.22, sz * d * 0.36], [Math.PI / 2, 0, 0], dark, `w${i}`)),
    )
  } else if (kind === 'rack') {
    parts.push(
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
        box([0.12, h, 0.12], [sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1)], <meshStandardMaterial {...MATERIAL.rack} />, `p${i}`)),
      ...[0.35, 0.75].map((f, i) =>
        box([w, 0.1, 0.12], [0, h * f, -d / 2 + 0.1], <meshStandardMaterial {...MATERIAL.safety} />, `b${i}`)),
      ...[0.35, 0.75].map((f, i) =>
        box([w, 0.1, 0.12], [0, h * f, d / 2 - 0.1], <meshStandardMaterial {...MATERIAL.safety} />, `c${i}`)),
      box([w * 0.4, 0.4, d * 0.6], [-w * 0.2, h * 0.35 + 0.2, 0], <meshStandardMaterial color="#8a6a44" roughness={0.95} />, 'pal1'),
      box([w * 0.35, 0.4, d * 0.6], [w * 0.22, h * 0.75 + 0.2, 0], <meshStandardMaterial color="#7a5f3d" roughness={0.95} />, 'pal2'),
    )
  }

  const beaconColor = BEACON[m.state]

  return (
    <group
      position={[m.position[0], 0, m.position[1]]}
      rotation={[0, m.rotation, 0]}
      onClick={(e) => { e.stopPropagation(); onSelect(m.id) }}
      onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { document.body.style.cursor = 'auto' }}
    >
      {parts}
      {/* operating-state beacon */}
      {m.kind !== 'rack' && (
        <mesh position={[0, h + 0.22, 0]} castShadow>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshStandardMaterial
            color={beaconColor}
            emissive={beaconColor}
            emissiveIntensity={m.state === 'abnormal' || m.state === 'emergency' ? 1.6 : 0.6}
            roughness={0.4}
          />
        </mesh>
      )}
      {/* selection ring */}
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(w, d) * 0.62, Math.max(w, d) * 0.72, 40]} />
          <meshBasicMaterial color="#2ec5e0" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

const MACHINE_LIGHT_SAFE = { color: '#e8a317', roughness: 0.7, metalness: 0.1 }

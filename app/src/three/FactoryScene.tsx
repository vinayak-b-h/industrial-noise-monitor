import React, { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useStore } from '../store/store'
import { FLOOR, ZONES } from '../model/factory'
import { MATERIAL, makeFloorTexture } from './scene'
import MachineMesh from './MachineMesh'
import { HeatPlane, SensorMarker } from './SceneObjects'

/** Straight wall segment between two floor points. */
function Wall({ x1, z1, x2, z2, h = 2.4, t = 0.18 }: {
  x1: number; z1: number; x2: number; z2: number; h?: number; t?: number
}) {
  const len = Math.hypot(x2 - x1, z2 - z1)
  const rot = Math.atan2(z2 - z1, x2 - x1)
  return (
    <mesh
      position={[(x1 + x2) / 2, h / 2, (z1 + z2) / 2]}
      rotation={[0, -rot, 0]}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[len, h, t]} />
      <meshStandardMaterial {...MATERIAL.wall} />
    </mesh>
  )
}

export default function FactoryScene() {
  const machines = useStore((s) => s.machines)
  const nodes = useStore((s) => s.nodes)
  const zones = useStore((s) => s.zones)
  const layers = useStore((s) => s.layers)
  const selectedNode = useStore((s) => s.selectedNode)
  const selectedMachine = useStore((s) => s.selectedMachine)
  const theme = useStore((s) => s.theme)
  const selectNode = useStore((s) => s.selectNode)
  const selectMachine = useStore((s) => s.selectMachine)
  const controls = useRef<OrbitControlsImpl>(null)

  const order = zones.map((z) => z.id)
  const floorTex = useMemo(() => makeFloorTexture(ZONES, order), [order.join(',')])

  const walls = useMemo(() => {
    const segs: [number, number, number, number][] = [
      // perimeter with a loading gate on the south side
      [0, 0, FLOOR.width, 0],
      [0, FLOOR.depth, 17, FLOOR.depth],
      [24, FLOOR.depth, FLOOR.width, FLOOR.depth],
      [0, 0, 0, FLOOR.depth],
      [FLOOR.width, 0, FLOOR.width, FLOOR.depth],
      // compressor room enclosure with a door gap
      [14, 0, 14, 8],
      [22, 0, 22, 8],
      [14, 8, 17, 8],
      [19, 8, 22, 8],
    ]
    return segs
  }, [])

  const reset = () => controls.current?.reset()

  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        orthographic
        camera={{ position: [40, 44, 44], zoom: 24, near: 0.1, far: 500 }}
        gl={{ antialias: true }}
        onPointerMissed={() => { selectNode(null); selectMachine(null) }}
        style={{ background: theme === 'dark' ? '#0b1119' : '#dfe6ee' }}
      >
        <color attach="background" args={[theme === 'dark' ? '#0b1119' : '#dfe6ee']} />
        <fog attach="fog" args={[theme === 'dark' ? '#0b1119' : '#dfe6ee', 70, 190]} />

        <ambientLight intensity={theme === 'dark' ? 0.5 : 0.75} />
        <directionalLight
          position={[26, 46, 18]}
          intensity={theme === 'dark' ? 1.15 : 1.35}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-30}
          shadow-camera-right={30}
          shadow-camera-top={30}
          shadow-camera-bottom={-30}
          shadow-camera-near={1}
          shadow-camera-far={120}
          shadow-bias={-0.0008}
        />
        <directionalLight position={[-24, 18, -16]} intensity={0.35} />

        {/* floor plate */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[FLOOR.width / 2, 0, FLOOR.depth / 2]} receiveShadow>
          <planeGeometry args={[FLOOR.width, FLOOR.depth]} />
          <meshStandardMaterial map={floorTex} roughness={0.95} metalness={0.02} />
        </mesh>

        {/* apron outside the building so the plate reads as an object */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[FLOOR.width / 2, -0.03, FLOOR.depth / 2]} receiveShadow>
          <planeGeometry args={[FLOOR.width + 16, FLOOR.depth + 16]} />
          <meshStandardMaterial color={theme === 'dark' ? '#080d13' : '#c9d3dd'} roughness={1} />
        </mesh>

        <HeatPlane />

        {walls.map((s, i) => <Wall key={i} x1={s[0]} z1={s[1]} x2={s[2]} z2={s[3]} />)}

        {layers.machines && machines.map((m) => (
          <MachineMesh key={m.id} machine={m} selected={selectedMachine === m.id} onSelect={selectMachine} />
        ))}

        {layers.sensors && nodes.map((n) => (
          <SensorMarker key={n.id} node={n} selected={selectedNode === n.id} onSelect={selectNode} />
        ))}

        <OrbitControls
          ref={controls}
          target={[FLOOR.width / 2, 0, FLOOR.depth / 2]}
          enableDamping
          dampingFactor={0.08}
          minZoom={10}
          maxZoom={90}
          maxPolarAngle={Math.PI / 2.15}
          minPolarAngle={0.25}
          screenSpacePanning
        />
      </Canvas>

      <button className="btn sm" style={{ position: 'absolute', right: 10, top: 10 }} onClick={reset}>
        ⟲ Reset view
      </button>
    </div>
  )
}

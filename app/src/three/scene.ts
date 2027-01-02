import * as THREE from 'three'
import { FactoryZone } from '../model/types'
import { FLOOR } from '../model/factory'
import { ZONE_COLORS } from '../ui/colors'

/** Industrial floor plate: concrete tone, 1 m grid, 5 m bays, zone outlines. */
export function makeFloorTexture(zones: FactoryZone[], order: string[]): THREE.CanvasTexture {
  const px = 16 // pixels per metre
  const c = document.createElement('canvas')
  c.width = FLOOR.width * px
  c.height = FLOOR.depth * px
  const x = c.getContext('2d')!

  x.fillStyle = '#141c26'
  x.fillRect(0, 0, c.width, c.height)

  // subtle concrete mottling
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(255,255,255,${Math.random() * 0.02})`
    x.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2)
  }

  // 1 m grid
  x.strokeStyle = 'rgba(255,255,255,0.045)'
  x.lineWidth = 1
  for (let m = 0; m <= FLOOR.width; m++) {
    x.beginPath(); x.moveTo(m * px, 0); x.lineTo(m * px, c.height); x.stroke()
  }
  for (let m = 0; m <= FLOOR.depth; m++) {
    x.beginPath(); x.moveTo(0, m * px); x.lineTo(c.width, m * px); x.stroke()
  }
  // 5 m bays
  x.strokeStyle = 'rgba(255,255,255,0.10)'
  for (let m = 0; m <= FLOOR.width; m += 5) {
    x.beginPath(); x.moveTo(m * px, 0); x.lineTo(m * px, c.height); x.stroke()
  }
  for (let m = 0; m <= FLOOR.depth; m += 5) {
    x.beginPath(); x.moveTo(0, m * px); x.lineTo(c.width, m * px); x.stroke()
  }

  // aisles: light the corridor band between the two rows of zones
  x.fillStyle = 'rgba(46,197,224,0.05)'
  x.fillRect(0, 10 * px, c.width, 2 * px)

  // zone outlines + names
  zones.forEach((z) => {
    const color = ZONE_COLORS[Math.max(0, order.indexOf(z.id)) % ZONE_COLORS.length]
    const [ox, oz, w, d] = z.rect
    x.strokeStyle = color
    x.globalAlpha = 0.55
    x.lineWidth = 2
    x.strokeRect(ox * px, oz * px, w * px, d * px)
    x.globalAlpha = 0.10
    x.fillStyle = color
    x.fillRect(ox * px, oz * px, w * px, d * px)
    x.globalAlpha = 0.75
    x.fillStyle = color
    x.font = '600 11px "Segoe UI", sans-serif'
    x.fillText(z.name.toUpperCase(), ox * px + 7, oz * px + 16)
    x.globalAlpha = 1
  })

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export const MATERIAL = {
  machineBody: { color: '#54647a', roughness: 0.62, metalness: 0.35 },
  machineDark: { color: '#33404f', roughness: 0.7, metalness: 0.3 },
  machineLight: { color: '#7d8ea3', roughness: 0.55, metalness: 0.4 },
  accent: { color: '#2ec5e0', roughness: 0.45, metalness: 0.2 },
  safety: { color: '#e8a317', roughness: 0.7, metalness: 0.1 },
  danger: { color: '#e5484d', roughness: 0.6, metalness: 0.15 },
  floorMark: { color: '#2b3949', roughness: 0.9, metalness: 0 },
  rack: { color: '#4a5c72', roughness: 0.8, metalness: 0.25 },
  wall: { color: '#222d3a', roughness: 0.92, metalness: 0.02 },
  glass: { color: '#8fd3e8', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.35 },
} as const

export const severityColor = (s: 'safe' | 'warning' | 'danger') =>
  s === 'danger' ? '#e5484d' : s === 'warning' ? '#e8a317' : '#35b877'

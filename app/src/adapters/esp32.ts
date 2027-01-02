/**
 * ESP32 adapter.
 *
 * Speaks EXACTLY the firmware contract in src/main.cpp — nothing added,
 * nothing renamed:
 *   GET {base}/data   -> { db, status, leq, dose, twa, peak, n, warn, danger,
 *                           cal, mute, std, ttl, live }
 *   GET {base}/set?warn=&danger=&cal=&mute=&std=
 *   GET {base}/reset
 * The firmware answers with Access-Control-Allow-Origin: * so the platform can
 * run on a different origin (Netlify) and still read the device.
 */

export interface DevicePayload {
  db: number
  status: 'SAFE' | 'WARNING' | 'DANGER'
  leq: number
  dose: number
  twa: number
  peak: number
  n: number
  warn: number
  danger: number
  cal: number
  mute: boolean
  std: 0 | 1
  ttl: number
  live: boolean
}

export interface DeviceSettings {
  warn?: number
  danger?: number
  cal?: number
  mute?: 0 | 1
  std?: 0 | 1
}

/** Base URL. Empty string means "the page is being served by the device itself". */
export function normaliseBase(raw: string): string {
  const v = (raw || '').trim().replace(/\/+$/, '')
  if (!v) return ''
  return /^https?:\/\//i.test(v) ? v : `http://${v}`
}

export async function fetchDevice(base: string, signal?: AbortSignal): Promise<DevicePayload> {
  const res = await fetch(`${base}/data`, { cache: 'no-store', signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const d = (await res.json()) as DevicePayload
  if (typeof d.db !== 'number' || Number.isNaN(d.db)) throw new Error('malformed payload')
  return d
}

export function pushSettings(base: string, s: DeviceSettings): void {
  if (!base && !location.pathname.includes('/data')) {
    /* still fine: same-origin page served by the device */
  }
  const q = new URLSearchParams()
  if (s.warn !== undefined) q.set('warn', String(s.warn))
  if (s.danger !== undefined) q.set('danger', String(s.danger))
  if (s.cal !== undefined) q.set('cal', String(s.cal))
  if (s.mute !== undefined) q.set('mute', String(s.mute))
  if (s.std !== undefined) q.set('std', String(s.std))
  fetch(`${base}/set?${q}`, { cache: 'no-store' }).catch(() => {})
}

export function resetDevice(base: string): void {
  fetch(`${base}/reset`, { cache: 'no-store' }).catch(() => {})
}

/** Why the device is unreachable — shown instead of a generic "offline". */
export function connectionHint(protocol: string, base: string, fails: number): string {
  if (base && protocol === 'https:') {
    return 'An HTTPS page cannot call a plain-http ESP32. Open the platform from the device address or from localhost.'
  }
  if (fails >= 4) {
    return base
      ? `No answer from ${base}. Check the address, the 2.4 GHz Wi-Fi and that the ESP32 is powered.`
      : 'No device on this address. Set the ESP32 address in Settings, or use the simulation.'
  }
  return 'Waiting for the ESP32…'
}

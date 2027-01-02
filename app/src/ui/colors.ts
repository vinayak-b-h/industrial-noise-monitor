/** Stable, severity-neutral palette so zone identity never reads as status. */
export const ZONE_COLORS = [
  '#2ec5e0', // machining — cyan
  '#7d8ff0', // compressor — indigo
  '#4fbfa8', // handling — teal
  '#c78bf0', // assembly — violet
  '#e0709a', // packaging — rose
  '#93a7bd', // storage — slate
] as const

export const zoneColor = (zoneId: string, order: string[]): string =>
  ZONE_COLORS[Math.max(0, order.indexOf(zoneId)) % ZONE_COLORS.length]

export const SEVERITY = {
  safe: '#35b877',
  warning: '#e8a317',
  danger: '#e5484d',
} as const

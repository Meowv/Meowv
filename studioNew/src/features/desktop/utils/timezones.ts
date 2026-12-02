import { defaultT } from '@/features/desktop/i18n/messages'
const commonZones = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Bangkok',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
  'Asia/Manila',
  'Asia/Riyadh',
  'Asia/Ho_Chi_Minh',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'Europe/Rome',
  'Europe/Madrid',
  'Europe/Amsterdam',
  'Europe/Zurich',
  'Europe/Istanbul',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Perth',
  'Pacific/Auckland',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
]

export const timeZones = [...new Set([
  'UTC',
  ...commonZones,
  ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []),
])]

export function supportedTimeZone(value?: string): string | undefined {
  if (!value) return undefined
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value })
    return value
  } catch {
    return undefined
  }
}

export function timeZoneLabel(zone: string, chinese: boolean): string {
  if (chinese && commonZones.includes(zone)) return defaultT(`widget.clock.zone.${zone}`)
  return zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone
}

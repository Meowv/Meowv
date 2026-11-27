const commonZones: Record<string, string> = {
  'Asia/Shanghai': '中国（北京／上海）',
  'Asia/Hong_Kong': '中国香港',
  'Asia/Taipei': '中国台北',
  'Asia/Tokyo': '东京',
  'Asia/Seoul': '首尔',
  'Asia/Singapore': '新加坡',
  'Asia/Kolkata': '印度',
  'Asia/Dubai': '迪拜',
  'Asia/Bangkok': '曼谷',
  'Asia/Jakarta': '雅加达',
  'Asia/Kuala_Lumpur': '吉隆坡',
  'Asia/Manila': '马尼拉',
  'Asia/Riyadh': '利雅得',
  'Asia/Ho_Chi_Minh': '胡志明市',
  'Europe/London': '伦敦',
  'Europe/Paris': '巴黎',
  'Europe/Berlin': '柏林',
  'Europe/Moscow': '莫斯科',
  'Europe/Rome': '罗马',
  'Europe/Madrid': '马德里',
  'Europe/Amsterdam': '阿姆斯特丹',
  'Europe/Zurich': '苏黎世',
  'Europe/Istanbul': '伊斯坦布尔',
  'America/New_York': '纽约',
  'America/Chicago': '芝加哥',
  'America/Denver': '丹佛',
  'America/Los_Angeles': '洛杉矶',
  'America/Anchorage': '阿拉斯加',
  'Pacific/Honolulu': '夏威夷',
  'America/Toronto': '多伦多',
  'America/Vancouver': '温哥华',
  'America/Mexico_City': '墨西哥城',
  'America/Sao_Paulo': '圣保罗',
  'America/Argentina/Buenos_Aires': '布宜诺斯艾利斯',
  'Australia/Sydney': '悉尼',
  'Australia/Melbourne': '墨尔本',
  'Australia/Perth': '珀斯',
  'Pacific/Auckland': '奥克兰',
  'Africa/Cairo': '开罗',
  'Africa/Johannesburg': '约翰内斯堡',
  'Africa/Lagos': '拉各斯',
}

export const timeZones = [...new Set([
  'UTC',
  ...Object.keys(commonZones),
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
  if (chinese && Object.hasOwn(commonZones, zone)) return commonZones[zone]!
  return zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone
}

type Name = readonly [zh: string, en: string]
export type CalendarEventKind = 'chinese' | 'international' | 'solarTerm'

export interface CalendarEvent {
  kind: CalendarEventKind
  name: Name
}

const lunarFormatter = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' })
const lunarChinese = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' })

const chineseDates: Record<string, Name> = {
  '1-1': ['元旦', 'New Year’s Day'],
  '3-8': ['妇女节', 'International Women’s Day'],
  '3-12': ['植树节', 'China Arbor Day'],
  '5-1': ['劳动节', 'Labour Day'],
  '5-4': ['青年节', 'Youth Day'],
  '6-1': ['儿童节', 'Children’s Day'],
  '8-1': ['建军节', 'PLA Army Day'],
  '9-10': ['教师节', 'Teachers’ Day'],
  '10-1': ['国庆节', 'China National Day'],
}

const lunarDates: Record<string, Name> = {
  '1-1': ['春节', 'Spring Festival'],
  '1-15': ['元宵节', 'Lantern Festival'],
  '2-2': ['龙抬头', 'Dragon Heads-raising Day'],
  '5-5': ['端午节', 'Dragon Boat Festival'],
  '7-7': ['七夕节', 'Qixi Festival'],
  '7-15': ['中元节', 'Ghost Festival'],
  '8-15': ['中秋节', 'Mid-Autumn Festival'],
  '9-9': ['重阳节', 'Double Ninth Festival'],
  '12-8': ['腊八节', 'Laba Festival'],
  '12-23': ['北方小年', 'Little New Year'],
  '12-24': ['南方小年', 'Little New Year'],
}

const internationalDates: Record<string, Name> = {
  '2-14': ['情人节', 'Valentine’s Day'],
  '3-17': ['圣帕特里克节', 'St. Patrick’s Day'],
  '4-1': ['愚人节', 'April Fools’ Day'],
  '4-22': ['世界地球日', 'Earth Day'],
  '10-31': ['万圣夜', 'Halloween'],
  '12-24': ['平安夜', 'Christmas Eve'],
  '12-25': ['圣诞节', 'Christmas Day'],
  '12-31': ['跨年夜', 'New Year’s Eve'],
}

// The conventional solar-term minute offsets keep the date aligned with the CatHeadTab baseline.
// Date lookup uses China Standard Time, while the resulting calendar day is local.
const solarTerms: ReadonlyArray<readonly [minutes: number, ...Name]> = [
  [0, '小寒', 'Minor Cold'], [21208, '大寒', 'Major Cold'],
  [42467, '立春', 'Start of Spring'], [63836, '雨水', 'Rain Water'],
  [85337, '惊蛰', 'Awakening of Insects'], [107014, '春分', 'Spring Equinox'],
  [128867, '清明', 'Qingming'], [150921, '谷雨', 'Grain Rain'],
  [173149, '立夏', 'Start of Summer'], [195551, '小满', 'Grain Buds'],
  [218072, '芒种', 'Grain in Ear'], [240693, '夏至', 'Summer Solstice'],
  [263343, '小暑', 'Minor Heat'], [285989, '大暑', 'Major Heat'],
  [308563, '立秋', 'Start of Autumn'], [331033, '处暑', 'End of Heat'],
  [353350, '白露', 'White Dew'], [375494, '秋分', 'Autumn Equinox'],
  [397447, '寒露', 'Cold Dew'], [419210, '霜降', 'Frost Descent'],
  [440795, '立冬', 'Start of Winter'], [462224, '小雪', 'Minor Snow'],
  [483532, '大雪', 'Major Snow'], [504758, '冬至', 'Winter Solstice'],
]

export function calendarDateKey(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

export function calendarDayDistance(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return (day(to) - day(from)) / 86_400_000
}

export function addCalendarDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function calendarMonth(date: Date): Date[] {
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  return Array.from({ length: 42 }, (_, index) => addCalendarDays(first, index - first.getDay()))
}

export function selectCalendarMonth(date: Date, year: number, monthIndex: number): Date {
  const last = new Date(year, monthIndex + 1, 0).getDate()
  return new Date(year, monthIndex, Math.min(date.getDate(), last))
}

function lunarParts(date: Date) {
  const parts = lunarFormatter.formatToParts(date)
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  const day = Number(parts.find((part) => part.type === 'day')?.value)
  return { month: Number.parseInt(month, 10), day, leap: month.endsWith('bis') }
}

export function lunarLabel(date: Date, chinese: boolean): string {
  if (chinese) return lunarChinese.format(date)
  const lunar = lunarParts(date)
  return `Lunar ${lunar.month}/${lunar.day}${lunar.leap ? ' (leap month)' : ''}`
}

function nthWeekday(year: number, monthIndex: number, weekday: number, occurrence: number): Date {
  const first = new Date(year, monthIndex, 1)
  return addCalendarDays(first, (weekday - first.getDay() + 7) % 7 + (occurrence - 1) * 7)
}

// Gregorian computus for Easter Sunday.
function easterSunday(year: number): Date {
  const century = Math.floor(year / 100)
  const cycle = year % 19
  const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3)
  const moon = (19 * cycle + century - Math.floor(century / 4) - correction + 15) % 30
  const sunday = (32 + 2 * (century % 4) + 2 * Math.floor((year % 100) / 4) - moon - year % 4) % 7
  const late = Math.floor((cycle + 11 * moon + 22 * sunday) / 451)
  const dayOffset = moon + sunday - 7 * late + 114
  return new Date(year, Math.floor(dayOffset / 31) - 1, dayOffset % 31 + 1)
}

const annualEvents = new Map<number, Map<string, CalendarEvent[]>>()

function eventsByDate(year: number): Map<string, CalendarEvent[]> {
  const cached = annualEvents.get(year)
  if (cached) return cached

  const events = new Map<string, CalendarEvent[]>()
  function add(date: Date, kind: CalendarEventKind, name: Name): void {
    const key = calendarDateKey(date)
    const day = events.get(key) ?? []
    day.push({ name, kind })
    events.set(key, day)
  }

  solarTerms.forEach(([minutes, zh, en]) => {
    const china = new Date(Date.UTC(1900, 0, 6, 10, 5) + (year - 1900) * 31_556_925_974.7 + minutes * 60_000)
    add(new Date(china.getUTCFullYear(), china.getUTCMonth(), china.getUTCDate()), zh === '清明' ? 'chinese' : 'solarTerm', [zh, en])
  })

  const easter = easterSunday(year)
  const thanksgiving = nthWeekday(year, 10, 4, 4)
  const lastMay = new Date(year, 4, 31)
  const movingEvents: ReadonlyArray<readonly [Date, Name]> = [
    [addCalendarDays(easter, -2), ['耶稣受难日', 'Good Friday']],
    [easter, ['复活节', 'Easter']],
    [nthWeekday(year, 0, 1, 3), ['马丁路德金纪念日', 'Martin Luther King Jr. Day']],
    [nthWeekday(year, 1, 1, 3), ['美国总统日', 'Presidents’ Day']],
    [nthWeekday(year, 4, 0, 2), ['母亲节', 'Mother’s Day']],
    [addCalendarDays(lastMay, -((lastMay.getDay() + 6) % 7)), ['美国阵亡将士纪念日', 'Memorial Day']],
    [nthWeekday(year, 5, 0, 3), ['父亲节', 'Father’s Day']],
    [nthWeekday(year, 8, 1, 1), ['美国劳动节', 'Labor Day']],
    [thanksgiving, ['感恩节', 'Thanksgiving']],
    [addCalendarDays(thanksgiving, 1), ['黑色星期五', 'Black Friday']],
    [addCalendarDays(thanksgiving, 4), ['网络星期一', 'Cyber Monday']],
  ]
  for (const [date, name] of movingEvents) add(date, 'international', name)
  annualEvents.set(year, events)
  return events
}

export function calendarEvents(date: Date): CalendarEvent[] {
  const lunar = lunarParts(date)
  const solarKey = `${date.getMonth() + 1}-${date.getDate()}`
  const events: CalendarEvent[] = []
  const lunarName = !lunar.leap && lunarDates[`${lunar.month}-${lunar.day}`]
  if (lunarName) events.push({ kind: 'chinese', name: lunarName })
  if (lunar.month === 12 && lunar.day >= 29) {
    const tomorrow = lunarParts(addCalendarDays(date, 1))
    if (tomorrow.month === 1) events.push({ kind: 'chinese', name: ['除夕', 'Lunar New Year’s Eve'] })
  }
  const fixedChinese = chineseDates[solarKey]
  const fixedInternational = internationalDates[solarKey]
  if (fixedChinese) events.push({ kind: 'chinese', name: fixedChinese })
  if (fixedInternational) events.push({ kind: 'international', name: fixedInternational })
  return events.concat(eventsByDate(date.getFullYear()).get(calendarDateKey(date)) ?? [])
}

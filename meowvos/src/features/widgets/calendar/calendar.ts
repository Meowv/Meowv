import { Lunar, Solar } from 'lunar-javascript';
import { addCalendarDays, cacheCalendarValue, calendarDateKey } from './calendarDates';

type Name = readonly [zh: string, en: string];
type CalendarEventKind = 'chinese' | 'international' | 'solarTerm';

export interface CalendarEvent {
  kind: CalendarEventKind;
  name: Name;
}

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
};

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
};

const internationalDates: Record<string, Name> = {
  '2-14': ['情人节', 'Valentine’s Day'],
  '3-17': ['圣帕特里克节', 'St. Patrick’s Day'],
  '4-1': ['愚人节', 'April Fools’ Day'],
  '4-22': ['世界地球日', 'Earth Day'],
  '10-31': ['万圣夜', 'Halloween'],
  '12-24': ['平安夜', 'Christmas Eve'],
  '12-25': ['圣诞节', 'Christmas Day'],
  '12-31': ['跨年夜', 'New Year’s Eve'],
};

const solarTerms: ReadonlyArray<Name> = [
  ['小寒', 'Minor Cold'],
  ['大寒', 'Major Cold'],
  ['立春', 'Start of Spring'],
  ['雨水', 'Rain Water'],
  ['惊蛰', 'Awakening of Insects'],
  ['春分', 'Spring Equinox'],
  ['清明', 'Qingming'],
  ['谷雨', 'Grain Rain'],
  ['立夏', 'Start of Summer'],
  ['小满', 'Grain Buds'],
  ['芒种', 'Grain in Ear'],
  ['夏至', 'Summer Solstice'],
  ['小暑', 'Minor Heat'],
  ['大暑', 'Major Heat'],
  ['立秋', 'Start of Autumn'],
  ['处暑', 'End of Heat'],
  ['白露', 'White Dew'],
  ['秋分', 'Autumn Equinox'],
  ['寒露', 'Cold Dew'],
  ['霜降', 'Frost Descent'],
  ['立冬', 'Start of Winter'],
  ['小雪', 'Minor Snow'],
  ['大雪', 'Major Snow'],
  ['冬至', 'Winter Solstice'],
];

function nthWeekday(year: number, monthIndex: number, weekday: number, occurrence: number): Date {
  const first = new Date(year, monthIndex, 1);
  return addCalendarDays(first, ((weekday - first.getDay() + 7) % 7) + (occurrence - 1) * 7);
}

// 用公历计算复活节星期日。
function easterSunday(year: number): Date {
  const century = Math.floor(year / 100);
  const cycle = year % 19;
  const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const moon = (19 * cycle + century - Math.floor(century / 4) - correction + 15) % 30;
  const sunday =
    (32 + 2 * (century % 4) + 2 * Math.floor((year % 100) / 4) - moon - (year % 4)) % 7;
  const late = Math.floor((cycle + 11 * moon + 22 * sunday) / 451);
  const dayOffset = moon + sunday - 7 * late + 114;
  return new Date(year, Math.floor(dayOffset / 31) - 1, (dayOffset % 31) + 1);
}

const annualEvents = new Map<number, Map<string, CalendarEvent[]>>();

function eventsByDate(year: number): Map<string, CalendarEvent[]> {
  const cached = annualEvents.get(year);
  if (cached) return cached;

  const events = new Map<string, CalendarEvent[]>();
  function add(key: string, kind: CalendarEventKind, name: Name): void {
    if (!key.startsWith(`${year}-`)) return;
    const day = events.get(key) ?? [];
    if (day.some((event) => event.name[0] === name[0])) return;
    day.push({ name, kind });
    events.set(key, day);
  }

  for (const [dates, kind] of [
    [chineseDates, 'chinese'],
    [internationalDates, 'international'],
  ] as const) {
    for (const [key, name] of Object.entries(dates)) {
      const [month, day] = key.split('-').map(Number);
      add(calendarDateKey(new Date(year, month! - 1, day)), kind, name);
    }
  }

  for (const lunarYear of [year - 1, year]) {
    for (const [key, name] of Object.entries(lunarDates)) {
      const [month, day] = key.split('-').map(Number);
      const solar = Lunar.fromYmd(lunarYear, month!, day!).getSolar();
      add(solar.toYmd(), 'chinese', name);
    }
    const newYear = Lunar.fromYmd(lunarYear + 1, 1, 1).getSolar();
    const eve = new Date(newYear.getYear(), newYear.getMonth() - 1, newYear.getDay() - 1);
    add(calendarDateKey(eve), 'chinese', ['除夕', 'Lunar New Year’s Eve']);
  }

  const terms = Solar.fromYmd(year, 7, 1).getLunar().getJieQiTable();
  for (const name of solarTerms) {
    const date = terms[name[0] === '冬至' ? 'DONG_ZHI' : name[0]];
    if (date) add(date.toYmd(), 'solarTerm', name);
  }

  const easter = easterSunday(year);
  const thanksgiving = nthWeekday(year, 10, 4, 4);
  const lastMay = new Date(year, 4, 31);
  const movingEvents: ReadonlyArray<readonly [Date, Name]> = [
    [addCalendarDays(easter, -2), ['耶稣受难日', 'Good Friday']],
    [easter, ['复活节', 'Easter']],
    [nthWeekday(year, 0, 1, 3), ['马丁路德金纪念日', 'Martin Luther King Jr. Day']],
    [nthWeekday(year, 1, 1, 3), ['美国总统日', 'Presidents’ Day']],
    [nthWeekday(year, 4, 0, 2), ['母亲节', 'Mother’s Day']],
    [
      addCalendarDays(lastMay, -((lastMay.getDay() + 6) % 7)),
      ['美国阵亡将士纪念日', 'Memorial Day'],
    ],
    [nthWeekday(year, 5, 0, 3), ['父亲节', 'Father’s Day']],
    [nthWeekday(year, 8, 1, 1), ['美国劳动节', 'Labor Day']],
    [thanksgiving, ['感恩节', 'Thanksgiving']],
    [addCalendarDays(thanksgiving, 1), ['黑色星期五', 'Black Friday']],
    [addCalendarDays(thanksgiving, 4), ['网络星期一', 'Cyber Monday']],
  ];
  for (const [date, name] of movingEvents) add(calendarDateKey(date), 'international', name);
  cacheCalendarValue(annualEvents, year, events, 16);
  return events;
}

export function calendarEvents(date: Date): readonly CalendarEvent[] {
  return eventsByDate(date.getFullYear()).get(calendarDateKey(date)) ?? [];
}

const lunarCache = new Map<string, ReturnType<typeof readLunarDate>>();

function readLunarDate(date: Date) {
  const lunar = Solar.fromYmd(date.getFullYear(), date.getMonth() + 1, date.getDate()).getLunar();
  const month = `${lunar.getMonthInChinese()}月`;
  const day = lunar.getDayInChinese();
  return {
    year: lunar.getYearInGanZhi(),
    zodiac: lunar.getYearShengXiao(),
    fullText: `${month}${day}`,
    shortText: lunar.getDay() === 1 ? month : day,
    numericMonth: Math.abs(lunar.getMonth()),
    numericDay: lunar.getDay(),
    isLeapMonth: lunar.getMonth() < 0,
  };
}

export function lunarDate(date: Date): ReturnType<typeof readLunarDate> {
  const key = calendarDateKey(date);
  const cached = lunarCache.get(key);
  if (cached) return cached;
  const value = readLunarDate(date);
  cacheCalendarValue(lunarCache, key, value, 800);
  return value;
}

export function lunarLabel(date: Date, chinese: boolean): string {
  const lunar = lunarDate(date);
  return chinese
    ? lunar.fullText
    : `Lunar ${lunar.numericMonth}/${lunar.numericDay}${lunar.isLeapMonth ? ' (leap month)' : ''}`;
}

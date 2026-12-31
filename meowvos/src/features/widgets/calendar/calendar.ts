import { eventNames } from '@/i18n/widgets/calendarEvents';
import { translate } from '@/i18n';
import { Lunar, Solar } from 'lunar-javascript';
import { addCalendarDays, cacheCalendarValue, calendarDateKey } from './calendarDates';

type Name = readonly [zh: string, en: string];
type CalendarEventKind = 'chinese' | 'international' | 'solarTerm';

export interface CalendarEvent {
  kind: CalendarEventKind;
  name: Name;
}

const chineseDates: Record<string, Name> = {
  '1-1': eventNames.newYearsDay,
  '3-8': eventNames.internationalWomensDay,
  '3-12': eventNames.chinaArborDay,
  '5-1': eventNames.labourDay,
  '5-4': eventNames.youthDay,
  '6-1': eventNames.childrensDay,
  '8-1': eventNames.plaArmyDay,
  '9-10': eventNames.teachersDay,
  '10-1': eventNames.chinaNationalDay,
};

const lunarDates: Record<string, Name> = {
  '1-1': eventNames.springFestival,
  '1-15': eventNames.lanternFestival,
  '2-2': eventNames.dragonHeadsRaisingDay,
  '5-5': eventNames.dragonBoatFestival,
  '7-7': eventNames.qixiFestival,
  '7-15': eventNames.ghostFestival,
  '8-15': eventNames.midAutumnFestival,
  '9-9': eventNames.doubleNinthFestival,
  '12-8': eventNames.labaFestival,
  '12-23': eventNames.northLittleNewYear,
  '12-24': eventNames.southLittleNewYear,
};

const internationalDates: Record<string, Name> = {
  '2-14': eventNames.valentineSDay,
  '3-17': eventNames.stPatricksDay,
  '4-1': eventNames.aprilFoolsDay,
  '4-22': eventNames.earthDay,
  '10-31': eventNames.halloween,
  '12-24': eventNames.christmasEve,
  '12-25': eventNames.christmasDay,
  '12-31': eventNames.newYearsEve,
};

const solarTerms: ReadonlyArray<Name> = [
  eventNames.minorCold,
  eventNames.majorCold,
  eventNames.startOfSpring,
  eventNames.rainWater,
  eventNames.awakeningOfInsects,
  eventNames.springEquinox,
  eventNames.qingming,
  eventNames.grainRain,
  eventNames.startOfSummer,
  eventNames.grainBuds,
  eventNames.grainInEar,
  eventNames.summerSolstice,
  eventNames.minorHeat,
  eventNames.majorHeat,
  eventNames.startOfAutumn,
  eventNames.endOfHeat,
  eventNames.whiteDew,
  eventNames.autumnEquinox,
  eventNames.coldDew,
  eventNames.frostDescent,
  eventNames.startOfWinter,
  eventNames.minorSnow,
  eventNames.majorSnow,
  eventNames.winterSolstice,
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
    add(calendarDateKey(eve), 'chinese', eventNames.lunarNewYearsEve);
  }

  const terms = Solar.fromYmd(year, 7, 1).getLunar().getJieQiTable();
  for (const name of solarTerms) {
    const date = terms[name === eventNames.winterSolstice ? 'DONG_ZHI' : name[0]];
    if (date) add(date.toYmd(), 'solarTerm', name);
  }

  const easter = easterSunday(year);
  const thanksgiving = nthWeekday(year, 10, 4, 4);
  const lastMay = new Date(year, 4, 31);
  const movingEvents: ReadonlyArray<readonly [Date, Name]> = [
    [addCalendarDays(easter, -2), eventNames.goodFriday],
    [easter, eventNames.easter],
    [nthWeekday(year, 0, 1, 3), eventNames.martinLutherKingJrDay],
    [nthWeekday(year, 1, 1, 3), eventNames.presidentsDay],
    [nthWeekday(year, 4, 0, 2), eventNames.motherSDay],
    [addCalendarDays(lastMay, -((lastMay.getDay() + 6) % 7)), eventNames.memorialDay],
    [nthWeekday(year, 5, 0, 3), eventNames.fatherSDay],
    [nthWeekday(year, 8, 1, 1), eventNames.laborDay],
    [thanksgiving, eventNames.thanksgiving],
    [addCalendarDays(thanksgiving, 1), eventNames.blackFriday],
    [addCalendarDays(thanksgiving, 4), eventNames.cyberMonday],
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
  const month = translate('zh', 'widget.calendar.month', { month: lunar.getMonthInChinese() });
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
    : translate('en', 'widget.calendar.numeric', {
        month: lunar.numericMonth,
        day: lunar.numericDay,
      }) + (lunar.isLeapMonth ? translate('en', 'widget.calendar.leap') : '');
}

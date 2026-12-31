import { curatedCities } from '@/i18n/timeZoneCities';
/** 城市目录条目。同一 IANA 时区只保留一个条目，其余写法进 `aliases`。 */
export interface ClockCity {
  id: string;
  /** 中文名，如「东京」。 */
  city: string;
  /** 英文名，如「Tokyo」。 */
  cityEn: string;
  /** 中文国家或地区名，如「日本」。 */
  country: string;
  countryEn: string;
  timezone: string;
  /** 搜索别名：拼音、旧称、同区城市等。 */
  aliases: readonly string[];
  /** 是否进入「常用城市」推荐。 */
  popular: boolean;
  /** 由时区列表兜底生成，城市名取自时区标识。 */
  generated?: boolean;
}

/** 城市名兜底：`America/New_York` → `New York`。 */
export function timeZoneCity(zone: string): string {
  if (zone === 'UTC') return 'UTC';
  return zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone;
}

/** 未收录时区的兜底条目；城市名直接取自时区标识。 */
function generatedCities(covered: ReadonlySet<string>): ClockCity[] {
  if (typeof Intl.supportedValuesOf !== 'function') return [];
  return Intl.supportedValuesOf('timeZone')
    .filter((zone) => !covered.has(zone))
    .map((zone) => {
      const name = timeZoneCity(zone);
      return {
        id: `zone:${zone}`,
        city: name,
        cityEn: name,
        country: '',
        countryEn: '',
        timezone: zone,
        aliases: [zone],
        popular: false,
        generated: true,
      };
    });
}

// 部分浏览器枚举旧名称（如 Asia/Calcutta），保留搜索和读取能力，列表只显示一次。
const catalogAliases = new Map<string, ClockCity>();
const CITY_CATALOG: ClockCity[] = [];
for (const city of curatedCities) {
  try {
    const resolved = new Intl.DateTimeFormat('en', { timeZone: city.timezone }).resolvedOptions()
      .timeZone;
    const entry =
      resolved === city.timezone ? city : { ...city, aliases: [...city.aliases, resolved] };
    CITY_CATALOG.push(entry);
    if (resolved !== city.timezone) catalogAliases.set(resolved, entry);
  } catch {
    // 旧浏览器可能尚不支持新时区名。
    continue;
  }
}
const catalogZones = new Set([
  ...catalogAliases.keys(),
  ...CITY_CATALOG.map(({ timezone }) => timezone),
]);

/** 全部可选城市：手工目录 + 时区兜底。搜索用这一份。 */
export const CLOCK_CITIES: readonly ClockCity[] = [
  ...CITY_CATALOG,
  ...generatedCities(catalogZones),
];

/** 常用城市：首次打开与选择弹窗的推荐位。 */
export const POPULAR_CITIES: readonly ClockCity[] = CITY_CATALOG.filter(({ popular }) => popular);

const byId = new Map(CLOCK_CITIES.map((city) => [city.id, city]));
const byZone = new Map(CLOCK_CITIES.map((city) => [city.timezone, city]));

export function cityById(id: string | undefined): ClockCity | undefined {
  return id ? byId.get(id) : undefined;
}

export function cityByZone(zone: string): ClockCity | undefined {
  return byZone.get(zone) ?? catalogAliases.get(zone);
}

export function cityName(city: ClockCity, language: string): string {
  return language === 'zh' ? city.city : city.cityEn;
}

export function countryName(city: ClockCity, language: string): string {
  return language === 'zh' ? city.country : city.countryEn;
}

function haystack(city: ClockCity): string {
  return [city.city, city.cityEn, city.country, city.countryEn, city.timezone, ...city.aliases]
    .join(' ')
    .replaceAll('_', ' ')
    .toLowerCase();
}

function normalized(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * 按城市名、国家、时区或别名搜索。
 *
 * 前缀命中排在包含命中之前；没有查询词时返回全部（由调用方决定展示范围）。
 */
export function searchCities(
  query: string,
  cities: readonly ClockCity[] = CLOCK_CITIES,
  limit = Infinity,
): ClockCity[] {
  const term = normalized(query).replaceAll('_', ' ');
  if (!term) return cities.slice(0, limit);
  const compact = term.replaceAll(' ', '');
  const prefix: ClockCity[] = [];
  const contains: ClockCity[] = [];
  for (const city of cities) {
    const text = haystack(city);
    if (text.startsWith(term) || normalized(city.cityEn).startsWith(term)) prefix.push(city);
    else if (text.includes(term) || text.replaceAll(' ', '').includes(compact)) contains.push(city);
    if (prefix.length >= limit) break;
  }
  return [...prefix, ...contains].slice(0, limit);
}

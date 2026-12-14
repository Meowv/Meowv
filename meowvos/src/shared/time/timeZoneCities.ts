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

/**
 * 城市目录。
 *
 * `Intl.supportedValuesOf('timeZone')` 给的是时区标识而不是城市，
 * 所以常用城市在这里手工维护；未收录的时区在文件末尾按时区兜底补全。
 * 一个时区只保留一个条目（北京与上海同区，上海进 `aliases`），
 * 这样用户不会添加出两张时间完全相同的卡片。
 */

function row(
  id: string,
  city: string,
  cityEn: string,
  country: string,
  countryEn: string,
  timezone: string,
  aliases: readonly string[] = [],
  popular = false,
): ClockCity {
  return { id, city, cityEn, country, countryEn, timezone, aliases, popular };
}

/** 手工维护的城市；`popular` 的条目进入「常用城市」。 */
const curatedCities: readonly ClockCity[] = [
  row(
    'beijing',
    '北京／上海',
    'Beijing',
    '中国',
    'China',
    'Asia/Shanghai',
    ['beijing', 'peking', '上海', 'shanghai', '中国'],
    true,
  ),
  row('hong-kong', '香港', 'Hong Kong', '中国香港', 'Hong Kong SAR China', 'Asia/Hong_Kong', [
    'hongkong',
    '香港',
    '中国香港',
  ]),
  row('taipei', '台北', 'Taipei', '中国台湾', 'Taiwan, China', 'Asia/Taipei', [
    'taipei',
    '台北',
    '中国台湾',
  ]),
  row('tokyo', '东京', 'Tokyo', '日本', 'Japan', 'Asia/Tokyo', ['tokyo', '东京', '日本'], true),
  row('seoul', '首尔', 'Seoul', '韩国', 'South Korea', 'Asia/Seoul', ['seoul', '首尔', '汉城']),
  row(
    'singapore',
    '新加坡',
    'Singapore',
    '新加坡',
    'Singapore',
    'Asia/Singapore',
    ['singapore', '新加坡'],
    true,
  ),
  row('bangkok', '曼谷', 'Bangkok', '泰国', 'Thailand', 'Asia/Bangkok', [
    'bangkok',
    '曼谷',
    '泰国',
  ]),
  row('jakarta', '雅加达', 'Jakarta', '印度尼西亚', 'Indonesia', 'Asia/Jakarta', [
    'jakarta',
    '雅加达',
  ]),
  row('kuala-lumpur', '吉隆坡', 'Kuala Lumpur', '马来西亚', 'Malaysia', 'Asia/Kuala_Lumpur', [
    'kualalumpur',
    '吉隆坡',
  ]),
  row('manila', '马尼拉', 'Manila', '菲律宾', 'Philippines', 'Asia/Manila', ['manila', '马尼拉']),
  row('ho-chi-minh', '胡志明市', 'Ho Chi Minh City', '越南', 'Vietnam', 'Asia/Ho_Chi_Minh', [
    'hochiminh',
    'saigon',
    '西贡',
    '胡志明',
  ]),
  row('new-delhi', '新德里', 'New Delhi', '印度', 'India', 'Asia/Kolkata', [
    'newdelhi',
    'delhi',
    'mumbai',
    '孟买',
    'kolkata',
    '加尔各答',
    '印度',
  ]),
  row('kathmandu', '加德满都', 'Kathmandu', '尼泊尔', 'Nepal', 'Asia/Kathmandu', [
    'kathmandu',
    '加德满都',
  ]),
  row('dhaka', '达卡', 'Dhaka', '孟加拉国', 'Bangladesh', 'Asia/Dhaka', ['dhaka', '达卡']),
  row('karachi', '卡拉奇', 'Karachi', '巴基斯坦', 'Pakistan', 'Asia/Karachi', [
    'karachi',
    '卡拉奇',
  ]),
  row('dubai', '迪拜', 'Dubai', '阿联酋', 'United Arab Emirates', 'Asia/Dubai', [
    'dubai',
    '迪拜',
    '阿联酋',
  ]),
  row('riyadh', '利雅得', 'Riyadh', '沙特阿拉伯', 'Saudi Arabia', 'Asia/Riyadh', [
    'riyadh',
    '利雅得',
  ]),
  row('tehran', '德黑兰', 'Tehran', '伊朗', 'Iran', 'Asia/Tehran', ['tehran', '德黑兰']),
  row('baghdad', '巴格达', 'Baghdad', '伊拉克', 'Iraq', 'Asia/Baghdad', ['baghdad', '巴格达']),
  row('almaty', '阿拉木图', 'Almaty', '哈萨克斯坦', 'Kazakhstan', 'Asia/Almaty', [
    'almaty',
    '阿拉木图',
  ]),
  row(
    'london',
    '伦敦',
    'London',
    '英国',
    'United Kingdom',
    'Europe/London',
    ['london', '伦敦', '英国'],
    true,
  ),
  row('dublin', '都柏林', 'Dublin', '爱尔兰', 'Ireland', 'Europe/Dublin', ['dublin', '都柏林']),
  row('lisbon', '里斯本', 'Lisbon', '葡萄牙', 'Portugal', 'Europe/Lisbon', ['lisbon', '里斯本']),
  row('paris', '巴黎', 'Paris', '法国', 'France', 'Europe/Paris', ['paris', '巴黎', '法国'], true),
  row('berlin', '柏林', 'Berlin', '德国', 'Germany', 'Europe/Berlin', ['berlin', '柏林', '德国']),
  row('amsterdam', '阿姆斯特丹', 'Amsterdam', '荷兰', 'Netherlands', 'Europe/Amsterdam', [
    'amsterdam',
    '阿姆斯特丹',
  ]),
  row('brussels', '布鲁塞尔', 'Brussels', '比利时', 'Belgium', 'Europe/Brussels', [
    'brussels',
    '布鲁塞尔',
  ]),
  row('zurich', '苏黎世', 'Zurich', '瑞士', 'Switzerland', 'Europe/Zurich', ['zurich', '苏黎世']),
  row('vienna', '维也纳', 'Vienna', '奥地利', 'Austria', 'Europe/Vienna', ['vienna', '维也纳']),
  row('prague', '布拉格', 'Prague', '捷克', 'Czechia', 'Europe/Prague', ['prague', '布拉格']),
  row('warsaw', '华沙', 'Warsaw', '波兰', 'Poland', 'Europe/Warsaw', ['warsaw', '华沙']),
  row('stockholm', '斯德哥尔摩', 'Stockholm', '瑞典', 'Sweden', 'Europe/Stockholm', [
    'stockholm',
    '斯德哥尔摩',
  ]),
  row('oslo', '奥斯陆', 'Oslo', '挪威', 'Norway', 'Europe/Oslo', ['oslo', '奥斯陆']),
  row('copenhagen', '哥本哈根', 'Copenhagen', '丹麦', 'Denmark', 'Europe/Copenhagen', [
    'copenhagen',
    '哥本哈根',
  ]),
  row('helsinki', '赫尔辛基', 'Helsinki', '芬兰', 'Finland', 'Europe/Helsinki', [
    'helsinki',
    '赫尔辛基',
  ]),
  row('rome', '罗马', 'Rome', '意大利', 'Italy', 'Europe/Rome', ['rome', 'roma', '罗马']),
  row('madrid', '马德里', 'Madrid', '西班牙', 'Spain', 'Europe/Madrid', ['madrid', '马德里']),
  row('athens', '雅典', 'Athens', '希腊', 'Greece', 'Europe/Athens', ['athens', '雅典']),
  row('bucharest', '布加勒斯特', 'Bucharest', '罗马尼亚', 'Romania', 'Europe/Bucharest', [
    'bucharest',
    '布加勒斯特',
  ]),
  row('kyiv', '基辅', 'Kyiv', '乌克兰', 'Ukraine', 'Europe/Kyiv', ['kyiv', 'kiev', '基辅']),
  row('moscow', '莫斯科', 'Moscow', '俄罗斯', 'Russia', 'Europe/Moscow', [
    'moscow',
    '莫斯科',
    '俄罗斯',
  ]),
  row('istanbul', '伊斯坦布尔', 'Istanbul', '土耳其', 'Türkiye', 'Europe/Istanbul', [
    'istanbul',
    '伊斯坦布尔',
  ]),
  row('cairo', '开罗', 'Cairo', '埃及', 'Egypt', 'Africa/Cairo', ['cairo', '开罗']),
  row('johannesburg', '约翰内斯堡', 'Johannesburg', '南非', 'South Africa', 'Africa/Johannesburg', [
    'johannesburg',
    '约翰内斯堡',
  ]),
  row('lagos', '拉各斯', 'Lagos', '尼日利亚', 'Nigeria', 'Africa/Lagos', ['lagos', '拉各斯']),
  row('nairobi', '内罗毕', 'Nairobi', '肯尼亚', 'Kenya', 'Africa/Nairobi', ['nairobi', '内罗毕']),
  row('casablanca', '卡萨布兰卡', 'Casablanca', '摩洛哥', 'Morocco', 'Africa/Casablanca', [
    'casablanca',
    '卡萨布兰卡',
  ]),
  row(
    'new-york',
    '纽约',
    'New York',
    '美国',
    'United States',
    'America/New_York',
    ['newyork', 'nyc', '纽约', '美国'],
    true,
  ),
  row('chicago', '芝加哥', 'Chicago', '美国', 'United States', 'America/Chicago', [
    'chicago',
    '芝加哥',
  ]),
  row('denver', '丹佛', 'Denver', '美国', 'United States', 'America/Denver', ['denver', '丹佛']),
  row('phoenix', '凤凰城', 'Phoenix', '美国', 'United States', 'America/Phoenix', [
    'phoenix',
    '凤凰城',
  ]),
  row(
    'los-angeles',
    '洛杉矶',
    'Los Angeles',
    '美国',
    'United States',
    'America/Los_Angeles',
    ['losangeles', '洛杉矶'],
    true,
  ),
  row('anchorage', '安克雷奇', 'Anchorage', '美国', 'United States', 'America/Anchorage', [
    'anchorage',
    '安克雷奇',
  ]),
  row('honolulu', '檀香山', 'Honolulu', '美国', 'United States', 'Pacific/Honolulu', [
    'honolulu',
    'hawaii',
    '夏威夷',
    '檀香山',
  ]),
  row('toronto', '多伦多', 'Toronto', '加拿大', 'Canada', 'America/Toronto', ['toronto', '多伦多']),
  row('vancouver', '温哥华', 'Vancouver', '加拿大', 'Canada', 'America/Vancouver', [
    'vancouver',
    '温哥华',
  ]),
  row('mexico-city', '墨西哥城', 'Mexico City', '墨西哥', 'Mexico', 'America/Mexico_City', [
    'mexicocity',
    '墨西哥城',
  ]),
  row('bogota', '波哥大', 'Bogotá', '哥伦比亚', 'Colombia', 'America/Bogota', ['bogota', '波哥大']),
  row('lima', '利马', 'Lima', '秘鲁', 'Peru', 'America/Lima', ['lima', '利马']),
  row('santiago', '圣地亚哥', 'Santiago', '智利', 'Chile', 'America/Santiago', [
    'santiago',
    '圣地亚哥',
  ]),
  row('sao-paulo', '圣保罗', 'São Paulo', '巴西', 'Brazil', 'America/Sao_Paulo', [
    'saopaulo',
    '圣保罗',
  ]),
  row(
    'buenos-aires',
    '布宜诺斯艾利斯',
    'Buenos Aires',
    '阿根廷',
    'Argentina',
    'America/Argentina/Buenos_Aires',
    ['buenosaires', '布宜诺斯艾利斯'],
  ),
  row(
    'sydney',
    '悉尼',
    'Sydney',
    '澳大利亚',
    'Australia',
    'Australia/Sydney',
    ['sydney', '悉尼', '澳大利亚'],
    true,
  ),
  row('melbourne', '墨尔本', 'Melbourne', '澳大利亚', 'Australia', 'Australia/Melbourne', [
    'melbourne',
    '墨尔本',
  ]),
  row('brisbane', '布里斯班', 'Brisbane', '澳大利亚', 'Australia', 'Australia/Brisbane', [
    'brisbane',
    '布里斯班',
  ]),
  row('perth', '珀斯', 'Perth', '澳大利亚', 'Australia', 'Australia/Perth', ['perth', '珀斯']),
  row('auckland', '奥克兰', 'Auckland', '新西兰', 'New Zealand', 'Pacific/Auckland', [
    'auckland',
    '奥克兰',
  ]),
  row('utc', '协调世界时', 'Coordinated Universal Time', 'UTC', 'UTC', 'UTC', [
    'utc',
    'gmt',
    '世界时',
  ]),
];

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

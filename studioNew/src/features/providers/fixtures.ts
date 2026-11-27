import type {
  ExchangeRatePayload,
  StockPayload,
  TrendingItem,
  TrendingKind,
  WeatherPayload,
} from './types'

/**
 * Development-only sample payloads.
 *
 * Rules this file exists to enforce:
 *   • They are loaded through a **dynamic import guarded by `import.meta.env.DEV`**, so the
 *     production bundle contains neither the data nor the module.
 *   • Every consumer labels the result as a fixture in the UI. A sample temperature must never be
 *     presented as live weather.
 *   • They are *shaped like* the real responses, so swapping to the real provider changes nothing
 *     in the components.
 *
 * The numbers are obviously synthetic on purpose (a plausible 23°C would be indistinguishable from
 * real data in a screenshot).
 */

const NOW = Date.now()

function trend(titles: Array<[string, string, string?]>): TrendingItem[] {
  return titles.map(([title, meta, extra]) => ({
    title,
    meta,
    extra,
    url: 'https://example.com/#fixture',
  }))
}

export const FIXTURE_TRENDING: Record<TrendingKind, TrendingItem[]> = {
  githubTrending: [
    { title: 'fixture-owner/sample-repo', meta: '1.2k stars today', extra: 'TypeScript', url: 'https://example.com/#fixture' },
    { title: 'fixture-owner/another-repo', meta: '840 stars today', extra: 'Python', url: 'https://example.com/#fixture' },
    { title: 'fixture-owner/third-repo', meta: '512 stars today', extra: 'Go', url: 'https://example.com/#fixture' },
    { title: 'fixture-owner/fourth-repo', meta: '301 stars today', extra: 'Rust', url: 'https://example.com/#fixture' },
  ],
  bilibiliHot: trend([
    ['示例视频标题一', '312.4万播放'],
    ['示例视频标题二', '201.8万播放'],
    ['示例视频标题三', '156.2万播放'],
  ]),
  xiaohongshuHot: trend([
    ['示例笔记标题一', '9.8万赞'],
    ['示例笔记标题二', '6.1万赞'],
    ['示例笔记标题三', '4.4万赞'],
  ]),
  weiboHot: trend([
    ['示例热搜话题一', '1,204,331'],
    ['示例热搜话题二', '982,110'],
    ['示例热搜话题三', '771,004'],
  ]),
  bbcNews: trend([
    ['Sample headline one', 'World'],
    ['Sample headline two', 'Business'],
    ['Sample headline three', 'Technology'],
  ]),
}

export const FIXTURE_WEATHER: WeatherPayload = {
  city: '示例城市',
  temperature: 23,
  unit: 'C',
  condition: '晴',
  icon: '☀️',
  humidity: 45,
  windSpeed: 3,
  updatedAt: NOW,
}

export const FIXTURE_STOCK: StockPayload = {
  quotes: [
    { symbol: 'SAMPLE.SS', name: '示例股票 A', price: 100.0, change: 1.2, changePercent: 1.21, market: 'CN' },
    { symbol: 'SAMPLE.HK', name: '示例股票 B', price: 55.5, change: -0.6, changePercent: -1.07, market: 'HK' },
  ],
  updatedAt: NOW,
}

export const FIXTURE_EXCHANGE: ExchangeRatePayload = {
  quotes: [
    { from: 'USD', to: 'CNY', rate: 7.1, changePercent: 0.12 },
    { from: 'EUR', to: 'CNY', rate: 7.8, changePercent: -0.05 },
  ],
  updatedAt: NOW,
}

/** Shown next to fixture data so it can never be mistaken for live output. */
export const FIXTURE_LABEL = 'SAMPLE'

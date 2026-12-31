import { defaultT } from '@/i18n';
/**
 * Radio Browser 目录访问。
 *
 * 只做目录读取与映射：不携带平台 Cookie / X-Meowv-User，不访问任意 URL。
 * 使用统一 API 入口，支持请求超时、取消及有限重试。
 */
import type { RadioScope } from '../queue';

export interface RadioStation {
  uuid: string;
  name: string;
  countryCode: string | null;
  iconUrl?: string;
  streamUrl?: string;
  resolvedStreamUrl?: string;
  codec?: string;
  bitrate?: number;
  isHls: boolean;
  cachedPlayable?: boolean;
}

export interface RadioPage {
  stations: RadioStation[];
  nextOffset: number | null;
}

export interface RadioCountry {
  code: string;
  stations: number;
}

const BASE_URL = 'https://all.api.radio-browser.info';
const MAX_ATTEMPTS = 2;
const TIMEOUT_MS = 8_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unknownName = () => defaultT('radio.unnamedStation');

export function isRadioUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function cleanName(value: unknown): string {
  if (typeof value !== 'string') return unknownName();

  const text = value
    .replace(/<[^>]*>/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return text ? text.slice(0, 120) : unknownName();
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (host === 'localhost' || host.endsWith('.local')) return true;
  if (host === '::1' || host === '0.0.0.0') return true;

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);

  if (!ipv4) return false;

  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];

  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** 只接受合法的 http(s) 地址，拒绝凭据、环回与已识别的私网字面地址。 */
export function safeStreamUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  try {
    const url = new URL(value.trim());

    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (url.username || url.password) return undefined;
    if (isPrivateHost(url.hostname)) return undefined;

    return url.toString();
  } catch {
    return undefined;
  }
}

/** 台标只接受 HTTPS，避免混合内容与不可信图片代理。 */
export function safeIconUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  try {
    const url = new URL(value.trim());

    return url.protocol === 'https:' && !isPrivateHost(url.hostname) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

interface RawStation {
  stationuuid?: unknown;
  name?: unknown;
  countrycode?: unknown;
  favicon?: unknown;
  url?: unknown;
  url_resolved?: unknown;
  codec?: unknown;
  bitrate?: unknown;
}

export function stationBitrate(value: unknown): number | undefined {
  if (typeof value !== 'number') return undefined;
  const rounded = Math.round(value);
  return Number.isSafeInteger(rounded) && rounded > 0 ? rounded : undefined;
}

export function mapStation(raw: RawStation): RadioStation | undefined {
  if (!isRadioUuid(raw.stationuuid)) return undefined;

  const stream = safeStreamUrl(raw.url_resolved) ?? safeStreamUrl(raw.url);

  if (!stream) return undefined;

  const resolved = safeStreamUrl(raw.url_resolved);

  const codec =
    typeof raw.codec === 'string' && raw.codec.trim() ? raw.codec.trim().slice(0, 24) : undefined;

  const countryCode =
    typeof raw.countrycode === 'string' && /^[A-Za-z]{2}$/.test(raw.countrycode)
      ? raw.countrycode.toUpperCase()
      : null;

  return {
    uuid: raw.stationuuid,
    name: cleanName(raw.name),
    countryCode,
    iconUrl: safeIconUrl(raw.favicon),
    streamUrl: stream,
    resolvedStreamUrl: resolved,
    codec,
    bitrate: stationBitrate(raw.bitrate),
    isHls: /hls/i.test(codec ?? '') || /\.m3u8(\?|$)/i.test(stream),
  };
}

/** 去重并保持原始顺序；过滤无效 UUID 与无流地址条目。 */
export function mapStations(raw: readonly RawStation[]): RadioStation[] {
  const seen = new Set<string>();
  const stations: RadioStation[] = [];

  for (const entry of raw) {
    const station = mapStation(entry);

    if (!station || seen.has(station.uuid) || !station.streamUrl) continue;

    seen.add(station.uuid);
    stations.push(station);
  }

  return stations;
}

class RadioDirectoryError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RadioDirectoryError';
  }
}

/** 合并外部取消信号与请求超时信号，兼容不支持 AbortSignal.any 的浏览器。 */
function mergeSignals(
  signal: AbortSignal,
  timeout: AbortSignal,
): { signal: AbortSignal; dispose: () => void } {
  if (typeof AbortSignal.any === 'function') {
    return {
      signal: AbortSignal.any([signal, timeout]),
      dispose: () => {},
    };
  }

  const controller = new AbortController();
  const abort = () => controller.abort();

  if (signal.aborted || timeout.aborted) controller.abort();

  signal.addEventListener('abort', abort, { once: true });
  timeout.addEventListener('abort', abort, { once: true });

  return {
    signal: controller.signal,
    dispose: () => {
      signal.removeEventListener('abort', abort);
      timeout.removeEventListener('abort', abort);
    },
  };
}

/**
 * 统一目录请求。
 *
 * 网络异常、请求超时、HTTP 408 和 5xx 允许有限重试。
 * HTTP 429、其他客户端错误及主动取消不进行重试。
 * 具有副作用的接口可通过 maxAttempts 禁用重试。
 */
async function request(
  path: string,
  signal: AbortSignal,
  maxAttempts = MAX_ATTEMPTS,
): Promise<unknown> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    signal.throwIfAborted();

    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
    const combined = mergeSignals(signal, timeout.signal);

    try {
      const response = await fetch(`${BASE_URL}${path}`, {
        signal: combined.signal,
        headers: {
          Accept: 'application/json',
        },
        credentials: 'omit',
      });

      if (response.status === 404) return [];

      if (response.status === 429) {
        throw new RadioDirectoryError('rate_limited', 'radio_rate_limited');
      }

      if (!response.ok) {
        const retryable = response.status === 408 || response.status >= 500;

        throw new RadioDirectoryError(
          retryable ? 'source_unavailable' : 'request_failed',
          `radio_http_${response.status}`,
        );
      }

      return (await response.json()) as unknown;
    } catch (error) {
      // 外部主动取消时，立即结束请求，不进行重试。
      signal.throwIfAborted();

      const retryable =
        timeout.signal.aborted ||
        error instanceof TypeError ||
        (error instanceof RadioDirectoryError && error.code === 'source_unavailable');

      // 不可重试错误，或已达到最大请求次数。
      if (!retryable || attempt === maxAttempts - 1) {
        if (timeout.signal.aborted) {
          throw new RadioDirectoryError('source_unavailable', 'radio_timeout');
        }

        throw error;
      }
    } finally {
      clearTimeout(timer);
      combined.dispose();
    }
  }

  throw new RadioDirectoryError('source_unavailable', 'radio_unavailable');
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export async function fetchCountries(signal: AbortSignal): Promise<RadioCountry[]> {
  const payload = asArray(await request('/json/countrycodes', signal));

  const countries = payload.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];

    const record = entry as {
      name?: unknown;
      stationcount?: unknown;
    };

    if (typeof record.name !== 'string' || !/^[A-Za-z]{2}$/.test(record.name)) {
      return [];
    }

    const stations = typeof record.stationcount === 'number' ? record.stationcount : 0;

    return [
      {
        code: record.name.toUpperCase(),
        stations,
      },
    ];
  });

  return countries.sort((a, b) => b.stations - a.stations);
}

export interface StationQuery {
  scope: RadioScope;
  offset: number;
  limit: number;
  /** 随机顺序用于“猜你喜欢”式浏览；目录列表默认按点击量降序。 */
  order?: 'clickcount' | 'random';
  signal: AbortSignal;
}

export async function fetchStations({
  scope,
  offset,
  limit,
  order = 'clickcount',
  signal,
}: StationQuery): Promise<RadioPage> {
  const query = new URLSearchParams({
    hidebroken: 'true',
    limit: String(limit),
    offset: String(offset),
  });

  if (scope.mode === 'country') {
    query.set('countrycode', scope.countryCode);
  }

  if (order === 'random') {
    query.set('order', 'random');
  } else {
    query.set('order', 'clickcount');
    query.set('reverse', 'true');
  }

  const payload = asArray(await request(`/json/stations/search?${query}`, signal));

  return {
    stations: mapStations(payload as RawStation[]),

    // 分页推进按原始行数判断，过滤后的条目不足一页也不能提前结束。
    nextOffset: payload.length >= limit ? offset + payload.length : null,
  };
}

export async function fetchStation(
  uuid: string,
  signal: AbortSignal,
): Promise<RadioStation | null> {
  if (!isRadioUuid(uuid)) return null;

  const payload = asArray(await request(`/json/stations/byuuid/${uuid}`, signal));

  return mapStations(payload as RawStation[])[0] ?? null;
}

/**
 * 点击计数返回的播放地址；失败不阻塞已知流起播。
 * 该接口具有统计副作用，仅请求一次，避免重复计数。
 */
export async function fetchClickUrl(
  uuid: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  if (!isRadioUuid(uuid)) return undefined;

  try {
    const payload = await request(`/json/url/${uuid}`, signal, 1);

    if (!payload || typeof payload !== 'object') return undefined;

    return safeStreamUrl((payload as { url?: unknown }).url);
  } catch {
    return undefined;
  }
}

export function countryName(code: string, language: string): string {
  try {
    const region = new Intl.DisplayNames([language || 'zh'], { type: 'region' });

    return region.of(code) ?? code;
  } catch {
    return code;
  }
}

/** 浏览器 locale 的显式地区；没有则回退全球。 */
export function localeRegion(language: string): string | undefined {
  try {
    const locale = new Intl.Locale(language);
    const region = locale.region;

    return region && /^[A-Z]{2}$/.test(region) ? region : undefined;
  } catch {
    return undefined;
  }
}

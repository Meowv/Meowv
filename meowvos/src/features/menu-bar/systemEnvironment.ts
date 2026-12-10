/**
 * 「关于 Meowv OS」使用的系统环境识别。
 *
 * 浏览器只暴露 UA、UA-CH 与少量能力接口，所以这里只做「能可靠判断才显示」的识别：
 * 认不出来返回 null，由界面显示「未知」，不猜值、不用模拟数据填充。
 */

export interface UserAgentBrand {
  brand: string;
  version: string;
}

/** `navigator.userAgentData` 的最小结构；不支持 UA-CH 的浏览器与测试可直接省略。 */
export interface UserAgentDataLike {
  platform?: string;
  brands?: readonly UserAgentBrand[];
}

export interface EnvironmentSource {
  userAgent: string;
  userAgentData?: UserAgentDataLike;
  maxTouchPoints?: number;
}

export interface SystemEnvironment {
  /** 操作系统名称；无法可靠识别时为 null。 */
  platform: string | null;
  browser: string | null;
  browserVersion: string | null;
}

interface BrowserMatch {
  name: string;
  version: string | null;
}

/** UA-CH 的 `platform` 取值到显示名称。 */
const UA_CH_PLATFORMS: Readonly<Record<string, string>> = {
  macOS: 'macOS',
  'Mac OS X': 'macOS',
  Windows: 'Windows',
  Linux: 'Linux',
  Android: 'Android',
  'Chrome OS': 'ChromeOS',
  'Chromium OS': 'ChromeOS',
  iOS: 'iOS',
};

const UA_PLATFORMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/Linux|X11/, 'Linux'],
];

/** 品牌名比 UA 更抗 UA Reduction；Chromium 不映射到具体浏览器。 */
const BROWSER_BRANDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/Microsoft Edge/i, 'Microsoft Edge'],
  [/Opera/i, 'Opera'],
  [/Google Chrome/i, 'Google Chrome'],
  [/Firefox/i, 'Firefox'],
  [/Safari/i, 'Safari'],
];

/** 顺序即优先级：Edge、Opera 的 UA 同时包含 Chrome/ 与 Safari/，必须排在两者之前。 */
const BROWSER_AGENTS: ReadonlyArray<readonly [RegExp, string, RegExp]> = [
  [/Edg(?:e|A|iOS)?\//, 'Microsoft Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/],
  [/OPR\/|OPiOS\//, 'Opera', /(?:OPR|OPiOS)\/([\d.]+)/],
  [/Firefox\/|FxiOS\//, 'Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
  [/Chrome\/|CriOS\//, 'Google Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
  [/Version\/[\d.]+.*Safari\//, 'Safari', /Version\/([\d.]+).*Safari\//],
];

export function detectPlatform(source: EnvironmentSource): string | null {
  const userAgent = source.userAgent;
  // HarmonyOS 的 UA 通常同时带 Android，必须先判断。
  if (/HarmonyOS|OpenHarmony/i.test(userAgent)) return 'HarmonyOS';
  if (/iPad/.test(userAgent)) return 'iPadOS';
  if (/iPhone|iPod/.test(userAgent)) return 'iOS';
  if (/Android/.test(userAgent)) return 'Android';
  // iPadOS 的「桌面网站」模式会把 UA 伪装成 Macintosh，只能靠触点数量区分。
  if (/Macintosh/.test(userAgent) && (source.maxTouchPoints ?? 0) > 1) return 'iPadOS';

  const fromUserAgentData = UA_CH_PLATFORMS[source.userAgentData?.platform ?? ''];
  if (fromUserAgentData) return fromUserAgentData;

  return UA_PLATFORMS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
}

function browserFromBrands(brands: readonly UserAgentBrand[] = []): BrowserMatch | null {
  for (const [pattern, name] of BROWSER_BRANDS) {
    const match = brands.find((brand) => pattern.test(brand.brand));
    if (match) return { name, version: match.version || null };
  }
  return null;
}

function browserFromUserAgent(userAgent: string): BrowserMatch | null {
  for (const [pattern, name, versionPattern] of BROWSER_AGENTS) {
    if (!pattern.test(userAgent)) continue;
    return { name, version: userAgent.match(versionPattern)?.[1] ?? null };
  }
  return null;
}

export function detectBrowser(source: EnvironmentSource): {
  name: string | null;
  version: string | null;
} {
  const fromBrands = browserFromBrands(source.userAgentData?.brands);
  const fromUserAgent = browserFromUserAgent(source.userAgent);
  const name = fromBrands?.name ?? fromUserAgent?.name ?? null;
  if (!name) return { name: null, version: null };

  // UA 的版本号带次版本，比 UA-CH brands 的主版本更完整；同名时优先用 UA 的。
  const version =
    fromUserAgent?.name === name
      ? fromUserAgent.version
      : (fromBrands?.version ?? fromUserAgent?.version ?? null);
  return { name, version: version && /^\d+(?:\.\d+)*$/.test(version) ? version : null };
}

export function detectEnvironment(source: EnvironmentSource): SystemEnvironment {
  const browser = detectBrowser(source);
  return {
    platform: detectPlatform(source),
    browser: browser.name,
    browserVersion: browser.version,
  };
}

/** 逻辑像素尺寸；不通过像素比推算物理分辨率。 */
export function formatScreenSize(width: number, height: number): string {
  return `${Math.round(width)} × ${Math.round(height)}`;
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : value < 10 ? 2 : value < 100 ? 1 : 0;
  // 去掉多余的尾随零，让「1 KB」「12.8 MB」保持简洁。
  return `${Number(value.toFixed(digits))} ${BYTE_UNITS[unit]}`;
}

/**
 * 当前站点来源的存储占用估算值。
 *
 * `StorageManager.estimate()` 不需要授权，也不代表设备磁盘容量；
 * 浏览器不支持或调用失败时返回 null，由界面隐藏该行。
 */
export async function readStorageUsage(): Promise<number | null> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!storage?.estimate) return null;
  try {
    const { usage } = await storage.estimate();
    return typeof usage === 'number' && Number.isFinite(usage) && usage >= 0 ? usage : null;
  } catch {
    return null;
  }
}

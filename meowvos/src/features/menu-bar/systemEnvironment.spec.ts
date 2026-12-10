import { describe, expect, it } from 'vitest';
import {
  detectBrowser,
  detectEnvironment,
  detectPlatform,
  formatBytes,
  formatScreenSize,
  readStorageUsage,
} from './systemEnvironment';

const macOSEdgeUa =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0';
const macOSChromeUa =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';
const macOSSafariUa =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const windowsFirefoxUa =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0';
const androidChromeUa =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36';

describe('detectPlatform', () => {
  it('识别桌面系统', () => {
    expect(detectPlatform({ userAgent: macOSEdgeUa })).toBe('macOS');
    expect(detectPlatform({ userAgent: windowsFirefoxUa })).toBe('Windows');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/152.0.0.0' })).toBe(
      'Linux',
    );
  });

  it('Android 不会被当作 Linux', () => {
    expect(detectPlatform({ userAgent: androidChromeUa })).toBe('Android');
  });

  it('区分 iOS、iPadOS 与伪装成 Mac 的 iPad', () => {
    expect(
      detectPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)' }),
    ).toBe('iOS');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)' })).toBe(
      'iPadOS',
    );
    expect(detectPlatform({ userAgent: macOSSafariUa, maxTouchPoints: 5 })).toBe('iPadOS');
  });

  it('HarmonyOS 优先于 UA 中的 Android', () => {
    expect(
      detectPlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 12; HarmonyOS 3.0) AppleWebKit/537.36',
      }),
    ).toBe('HarmonyOS');
  });

  it('优先使用 UA-CH 的 platform，认不出来时返回 null', () => {
    expect(detectPlatform({ userAgent: '', userAgentData: { platform: 'Windows' } })).toBe(
      'Windows',
    );
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Unknown)' })).toBeNull();
  });
});

describe('detectBrowser', () => {
  it('Edge 不会被误判为 Chrome', () => {
    expect(detectBrowser({ userAgent: macOSEdgeUa })).toEqual({
      name: 'Microsoft Edge',
      version: '152.0.0.0',
    });
  });

  it('识别 Chrome、Safari 与 Firefox 的版本', () => {
    expect(detectBrowser({ userAgent: macOSChromeUa })).toEqual({
      name: 'Google Chrome',
      version: '152.0.0.0',
    });
    expect(detectBrowser({ userAgent: macOSSafariUa })).toEqual({
      name: 'Safari',
      version: '17.5',
    });
    expect(detectBrowser({ userAgent: windowsFirefoxUa })).toEqual({
      name: 'Firefox',
      version: '128.0',
    });
    expect(detectBrowser({ userAgent: androidChromeUa }).name).toBe('Google Chrome');
  });

  it('UA-CH 品牌优先，缺少 UA 版本时回退到品牌版本', () => {
    // UA 里没有 Edg/ 令牌时无法取到完整版本，退回 brands 的主版本。
    expect(
      detectBrowser({
        userAgent: 'Mozilla/5.0 Chrome/152.0.0.0 Safari/537.36',
        userAgentData: {
          brands: [
            { brand: 'Chromium', version: '152' },
            { brand: 'Microsoft Edge', version: '152' },
          ],
        },
      }),
    ).toEqual({ name: 'Microsoft Edge', version: '152' });
    expect(
      detectBrowser({
        userAgent: 'Mozilla/5.0',
        userAgentData: { brands: [{ brand: 'Opera', version: '109' }] },
      }),
    ).toEqual({ name: 'Opera', version: '109' });
  });

  it('认不出来时返回 null，不猜测', () => {
    expect(detectBrowser({ userAgent: 'Mozilla/5.0 (compatible; Bot/1.0)' })).toEqual({
      name: null,
      version: null,
    });
  });
});

it('组合出完整的环境快照', () => {
  expect(detectEnvironment({ userAgent: macOSEdgeUa })).toEqual({
    platform: 'macOS',
    browser: 'Microsoft Edge',
    browserVersion: '152.0.0.0',
  });
});

it('按逻辑像素输出屏幕尺寸', () => {
  expect(formatScreenSize(1512, 982)).toBe('1512 × 982');
  expect(formatScreenSize(1512.4, 981.6)).toBe('1512 × 982');
});

it('按 B/KB/MB/GB 自动换算存储占用', () => {
  expect(formatBytes(0)).toBe('0 B');
  expect(formatBytes(1023)).toBe('1023 B');
  expect(formatBytes(1024)).toBe('1 KB');
  expect(formatBytes(512 * 1024)).toBe('512 KB');
  expect(formatBytes(13_421_772)).toBe('12.8 MB');
  expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5 GB');
  expect(formatBytes(Number.NaN)).toBe('');
});

it('存储估算失败时返回 null', async () => {
  const original = navigator.storage;
  try {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate: async () => ({ usage: 4096, quota: 8192 }) },
    });
    expect(await readStorageUsage()).toBe(4096);

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: async () => {
          throw new Error('denied');
        },
      },
    });
    expect(await readStorageUsage()).toBeNull();

    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
    expect(await readStorageUsage()).toBeNull();
  } finally {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: original });
  }
});

import { describe, expect, it } from 'vitest';
import { checkLinkUrl, isAllowedLinkUrl, prepareLinkUrl } from '@/shared/urlPolicy';

/**
 * URL 策略测试。
 *
 * 与原项目单测逐例对应。两端实现必须一致：
 * 客户端尽早拒绝以给出反馈，服务端做权威拒绝。
 * 一旦分歧，UI 会接受 API 拒绝的链接，或更糟地反过来。
 */

describe('checkLinkUrl', () => {
  const allowed = [
    'https://github.com',
    'http://localhost:8080/path',
    'https://example.com/a/b?c=d#e',
    'HTTPS://EXAMPLE.COM',
    'https://例子.测试/路径',
  ];

  for (const url of allowed) {
    it(`allows ${url}`, () => {
      expect(checkLinkUrl(url)).toEqual({ ok: true });
      expect(isAllowedLinkUrl(url)).toBe(true);
    });
  }

  const blocked: Array<[string, string]> = [
    ['javascript:alert(1)', 'javascript'],
    ['JavaScript:alert(1)', 'javascript'],
    ['data:text/html,<h1>x</h1>', 'data'],
    ['vbscript:msgbox(1)', 'vbscript'],
    ['file:///etc/passwd', 'file'],
    ['chrome://settings', 'chrome'],
    ['chrome-extension://abc/page.html', 'chrome-extension'],
    ['about:blank', 'about'],
    ['ftp://example.com', 'ftp'],
  ];

  for (const [url, scheme] of blocked) {
    it(`blocks the ${scheme} scheme`, () => {
      const result = checkLinkUrl(url);
      expect(result.ok).toBe(false);
      expect(result.reason).toContain(scheme);
      expect(isAllowedLinkUrl(url)).toBe(false);
    });
  }

  it('rejects control characters that could smuggle a second scheme', () => {
    const result = checkLinkUrl('java\nscript:alert(1)');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('control characters');
  });

  it('rejects a relative URL', () => {
    const result = checkLinkUrl('/relative/path');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('not absolute');
  });

  it('rejects empty and non-string input', () => {
    expect(checkLinkUrl('').reason).toContain('empty');
    expect(checkLinkUrl('   ').reason).toContain('empty');
    expect(checkLinkUrl(undefined).ok).toBe(false);
    expect(checkLinkUrl(42).ok).toBe(false);
  });
});

describe('prepareLinkUrl', () => {
  it('adds HTTPS to a hostname and keeps an explicit HTTP address', () => {
    expect(prepareLinkUrl('  github.com/owner  ')).toBe('https://github.com/owner');
    expect(prepareLinkUrl('http://localhost:4002')).toBe('http://localhost:4002');
    expect(prepareLinkUrl('example.com:8443')).toBe('https://example.com:8443');
  });

  it.each(['1', '127.1', '192.168.0', 'https://1:8080/path', '0x7f000001'])(
    'rejects abbreviated IPv4 input %s',
    (value) => expect(prepareLinkUrl(value)).toBeNull(),
  );

  it('keeps complete IP addresses and numeric domain labels', () => {
    for (const host of ['192.168.0.1:8080/path', '[::1]:8080', '1.example.com']) {
      expect(prepareLinkUrl(host)).toBe(`https://${host}`);
    }
  });

  it.each([
    '/relative',
    '//example.com',
    'a@example.com',
    'not a website',
    'https:///example.com',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'file:///tmp/icon.png',
    'ftp://example.com',
  ])('rejects unsupported or malformed input %s', (value) =>
    expect(prepareLinkUrl(value)).toBeNull(),
  );
});

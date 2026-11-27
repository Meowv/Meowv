import { describe, expect, it } from 'vitest'
import { checkLinkUrl, isAllowedLinkUrl } from '../utils/urlPolicy'

/**
 * URL policy tests.
 *
 * These mirror `原项目单测` cases one-for-one. The two implementations must agree:
 * the client rejects early for feedback, the server rejects authoritatively. A divergence would
 * mean the UI accepts a link the API refuses (or worse, the reverse).
 */

describe('checkLinkUrl', () => {
  const allowed = [
    'https://github.com',
    'http://localhost:8080/path',
    'https://example.com/a/b?c=d#e',
    'HTTPS://EXAMPLE.COM',
    'https://例子.测试/路径',
  ]

  for (const url of allowed) {
    it(`allows ${url}`, () => {
      expect(checkLinkUrl(url)).toEqual({ ok: true })
      expect(isAllowedLinkUrl(url)).toBe(true)
    })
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
  ]

  for (const [url, scheme] of blocked) {
    it(`blocks the ${scheme} scheme`, () => {
      const result = checkLinkUrl(url)
      expect(result.ok).toBe(false)
      expect(result.reason).toContain(scheme)
      expect(isAllowedLinkUrl(url)).toBe(false)
    })
  }

  it('rejects control characters that could smuggle a second scheme', () => {
    const result = checkLinkUrl('java\nscript:alert(1)')
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('control characters')
  })

  it('rejects a relative URL', () => {
    const result = checkLinkUrl('/relative/path')
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('not absolute')
  })

  it('rejects empty and non-string input', () => {
    expect(checkLinkUrl('').reason).toContain('empty')
    expect(checkLinkUrl('   ').reason).toContain('empty')
    expect(checkLinkUrl(undefined).ok).toBe(false)
    expect(checkLinkUrl(42).ok).toBe(false)
  })
})

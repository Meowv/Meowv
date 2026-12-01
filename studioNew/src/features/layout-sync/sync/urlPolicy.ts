/**
 * 导入链接项的 URL 策略 —— Studio 布局服务白名单的客户端镜像。
 *
 * 放在 layout-sync 内部，使导入链路自成一体：保存的 `javascript:` URL
 * 必须让导入失败，而不是在下次加载桌面时变成可执行代码。
 */

const ALLOWED_SCHEMES = new Set(['http:', 'https:'])

export interface UrlCheck {
  ok: boolean
  reason?: string
}

/** 绝对 http/https URL 返回 `{ ok: true }`，否则返回原因。 */
export function checkLinkUrl(url: unknown): UrlCheck {
  if (typeof url !== 'string' || url.trim() === '') {
    return { ok: false, reason: 'URL is empty.' }
  }

  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(url)) {
    return { ok: false, reason: 'URL contains control characters.' }
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, reason: 'URL is not absolute.' }
  }

  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    return {
      ok: false,
      reason: `Scheme '${parsed.protocol.replace(':', '')}' is not allowed; only http and https are permitted.`,
    }
  }

  return { ok: true }
}

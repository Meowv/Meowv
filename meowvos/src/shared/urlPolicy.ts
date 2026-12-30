/**
 * 桌面链接项的 URL 策略 —— 与原项目 `LinkUrlPolicy` 的客户端镜像。
 *
 * 原实现原样保存 `url` 并传给 `window.open`，导致 `javascript:` 载荷在每次加载时成为存储型 XSS。
 * 现在两端执行同一套白名单：客户端即时反馈，服务端作为不可绕过的执行点。
 */

const ALLOWED_SCHEMES = new Set(['http:', 'https:']);

export interface UrlCheck {
  ok: boolean;
  /** `ok` 为 false 时填充。 */
  reason?: string;
}

/**
 * 绝对 http/https URL 返回 `{ ok: true }`，否则返回原因。
 *
 * 解析前先拒绝控制字符：URL 中本就不合法，且它们是把第二套协议
 * 蒙混过朴素前缀判断的常用手段（`java\nscript:`）。
 */
export function checkLinkUrl(url: unknown): UrlCheck {
  if (typeof url !== 'string' || url.trim() === '') {
    return { ok: false, reason: 'URL is empty.' };
  }

  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(url)) {
    return { ok: false, reason: 'URL contains control characters.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'URL is not absolute.' };
  }

  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    return {
      ok: false,
      reason: `Scheme '${parsed.protocol.replace(':', '')}' is not allowed; only http and https are permitted.`,
    };
  }

  return { ok: true };
}

/** 只需要布尔结果时的便捷判定。 */
export function isAllowedLinkUrl(url: unknown): url is string {
  return checkLinkUrl(url).ok;
}

/** 只在新增或编辑链接时补全网址，已有链接仍按绝对 URL 校验。 */
export function prepareLinkUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /[\s\\]/.test(trimmed) || /^https?:\/\/\//i.test(trimmed)) return null;
  const explicit = /^https?:\/\//i.test(trimmed);
  if (!explicit && /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return null;
  const candidate = explicit ? trimmed : `https://${trimmed}`;
  if (!isAllowedLinkUrl(candidate)) return null;
  const parsed = new URL(candidate);
  // URL 会把 1、127.1 等简写扩展成 IPv4，输入时只接受完整的点分十进制地址。
  if (/^\d+(?:\.\d+){3}$/.test(parsed.hostname)) {
    const authority = candidate.slice(candidate.indexOf('//') + 2).split(/[/?#]/, 1)[0]!;
    const host = authority.slice(authority.lastIndexOf('@') + 1).split(':', 1)[0];
    if (host !== parsed.hostname) return null;
  }
  if (
    !explicit &&
    (trimmed.startsWith('/') ||
      parsed.username ||
      parsed.password ||
      !(
        parsed.hostname.includes('.') ||
        parsed.hostname.startsWith('[') ||
        parsed.hostname === 'localhost'
      ))
  )
    return null;
  return candidate;
}

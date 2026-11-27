/**
 * URL policy for desktop link items — client mirror of
 * `原项目的 LinkUrlPolicy`.
 *
 * The original stored `url` verbatim and passed it to `window.open`, so a stored
 * `javascript:` payload became stored XSS on every load. Both sides now enforce the same
 * allowlist: the client so the user gets immediate feedback, the server because it is the
 * enforcement point that cannot be bypassed.
 */

const ALLOWED_SCHEMES = new Set(['http:', 'https:'])

export interface UrlCheck {
  ok: boolean
  /** Populated when `ok` is false. */
  reason?: string
}

/**
 * Returns `{ ok: true }` for an absolute http/https URL, otherwise a reason.
 *
 * Control characters are rejected before parsing: they are never legal in a URL and are the
 * usual way a second scheme is smuggled past a naive prefix test (`java\nscript:`).
 */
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

/** Convenience predicate for call sites that only need the boolean. */
export function isAllowedLinkUrl(url: unknown): url is string {
  return checkLinkUrl(url).ok
}

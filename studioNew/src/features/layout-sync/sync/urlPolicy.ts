/**
 * URL policy for imported link items — client mirror of the studio layout service's allowlist.
 *
 * Kept local to layout-sync so the import path stays self-contained: a stored `javascript:` URL
 * must fail the import instead of becoming executable on the next desktop load.
 */

const ALLOWED_SCHEMES = new Set(['http:', 'https:'])

export interface UrlCheck {
  ok: boolean
  reason?: string
}

/** Returns `{ ok: true }` for an absolute http/https URL, otherwise a reason. */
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

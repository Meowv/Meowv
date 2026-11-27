/**
 * Storage namespacing: `server origin + user id`.
 *
 * The original used flat keys (`studio-layout-storage`, `studio-config`). Three failure
 * modes followed, all of which this module removes:
 *
 *   1. **Account bleed.** Signing in as user B on a browser that had user A's data briefly
 *      rendered A's desktop, because storage was read before the server response arrived.
 *   2. **Server bleed.** Pointing the client at another server still read, and could then write,
 *      the previous server's cached state.
 *
 * Every persisted record now lives under `studio:v2:<origin>:<user>:<logicalKey>`.
 */

/** Which server and which signed-in user a record belongs to. */
export interface StorageScope {
  /** Absolute origin of the API server, e.g. `http://localhost:5000`. */
  serverOrigin: string
  /** Authenticated user id, or `null` for the signed-out namespace. */
  userId: string | null
}

/** Bump only alongside a migration of the layout data. */
export const STORAGE_SCHEMA_VERSION = 2

const KEY_PREFIX = 'studio'
const ANON_SEGMENT = 'anon'

/** Normalises a configured API base into a bare origin. */
export function normalizeServerOrigin(input: string): string {
  const trimmed = (input ?? '').trim()
  if (trimmed === '') return 'unknown-origin'

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`

  try {
    const url = new URL(withScheme)
    return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}`
  } catch {
    // Never throw on a config typo during boot: a stable sentinel keeps storage addressable and
    // the misconfiguration is reported by the health check instead.
    return 'unknown-origin'
  }
}

/** Turns an arbitrary string into a key-safe segment. Deterministic; not reversible. */
export function scopeSegment(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'x'}-${checksum(value)}`
}

/** Small, stable, dependency-free checksum (FNV-1a 32-bit, base36). */
function checksum(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/** Builds the fully-qualified storage key for a logical key inside a scope. */
export function buildStorageKey(logicalKey: string, scope: StorageScope): string {
  const origin = scopeSegment(normalizeServerOrigin(scope.serverOrigin))
  const user = scope.userId === null || scope.userId === '' ? ANON_SEGMENT : scopeSegment(scope.userId)
  return `${KEY_PREFIX}:v${STORAGE_SCHEMA_VERSION}:${origin}:${user}:${logicalKey}`
}

/** Prefix shared by every record in a scope; useful for listing and for clearing. */
export function scopePrefix(scope: StorageScope): string {
  const origin = scopeSegment(normalizeServerOrigin(scope.serverOrigin))
  const user = scope.userId === null || scope.userId === '' ? ANON_SEGMENT : scopeSegment(scope.userId)
  return `${KEY_PREFIX}:v${STORAGE_SCHEMA_VERSION}:${origin}:${user}:`
}

/** Parsed form of a storage key, used by cleanup and by tests. */
export interface ParsedStorageKey {
  version: number
  originSegment: string
  userSegment: string
  logicalKey: string
}

/** Parses a key produced by {@link buildStorageKey}. Returns `null` for foreign keys. */
export function parseStorageKey(key: string): ParsedStorageKey | null {
  const parts = key.split(':')
  if (parts.length < 5) return null
  const [prefix, versionPart, originSegment, userSegment, ...rest] = parts
  if (prefix !== KEY_PREFIX || !versionPart?.startsWith('v')) return null
  const version = Number.parseInt(versionPart.slice(1), 10)
  if (!Number.isFinite(version) || !originSegment || !userSegment || rest.length === 0) return null
  return { version, originSegment, userSegment, logicalKey: rest.join(':') }
}

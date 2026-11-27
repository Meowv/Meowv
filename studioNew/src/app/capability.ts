/**
 * Build-time capability gates.
 *
 * `VITE_ENABLE_REGISTRATION` defaults to `null` ("follow the server"): the client never hides a
 * feature that the server allows. Account code must combine this flag with `/auth/config`.
 * `VITE_LEGACY_API_BASE` empty means Adapt sources are unavailable and must say so explicitly.
 */

export interface CapabilityConfig {
  remoteWidgets: boolean
  explore: boolean
  /** `null` means defer the decision to `GET /api/studio/auth/config`. */
  registration: boolean | null
  legacyApiBase: string
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback
  return !/^(0|false|no|off)$/i.test(value.trim())
}

export function readCapabilityConfig(env?: ImportMetaEnv): CapabilityConfig {
  const source = env ?? import.meta.env ?? ({} as ImportMetaEnv)
  const registrationRaw = (source.VITE_ENABLE_REGISTRATION ?? '').trim()
  return {
    remoteWidgets: parseBoolean(source.VITE_ENABLE_REMOTE_WIDGETS, false),
    explore: parseBoolean(source.VITE_ENABLE_EXPLORE, true),
    registration: registrationRaw === '' ? null : parseBoolean(registrationRaw, true),
    legacyApiBase: (source.VITE_LEGACY_API_BASE ?? '').trim(),
  }
}

export const capabilityConfig: CapabilityConfig = readCapabilityConfig()

/**
 * True when a named capability is enabled in this build.
 * Unknown names default to `false` so a new gate can never accidentally expose itself.
 */
export function isCapabilityEnabled(name: string): boolean {
  switch (name) {
    case 'remote-widgets':
    case 'remoteWidgets':
    case 'remote_widgets':
      return capabilityConfig.remoteWidgets
    case 'explore':
      return capabilityConfig.explore
    case 'registration':
      // null = client does not gate; the server's auth/config remains authoritative.
      return capabilityConfig.registration ?? true
    case 'legacy-api':
    case 'legacyApi':
      return capabilityConfig.legacyApiBase !== ''
    default:
      return false
  }
}

/** Base URL for Adapt capabilities; empty string means unavailable. */
export function getLegacyApiBase(): string {
  return capabilityConfig.legacyApiBase
}

/**
 * Build-time capability gates.
 *
 * Registration and remote-data availability are server concerns. Keep only the build-time gates
 * that actually control a feature registered by the application shell.
 */

interface CapabilityConfig {
  explore: boolean
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback
  return !/^(0|false|no|off)$/i.test(value.trim())
}

function readCapabilityConfig(env?: ImportMetaEnv): CapabilityConfig {
  const source = env ?? import.meta.env ?? ({} as ImportMetaEnv)
  return {
    explore: parseBoolean(source.VITE_ENABLE_EXPLORE, true),
  }
}

const capabilityConfig: CapabilityConfig = readCapabilityConfig()

/**
 * True when a named capability is enabled in this build.
 * Unknown names default to `false` so a new gate can never accidentally expose itself.
 */
export function isCapabilityEnabled(name: string): boolean {
  switch (name) {
    case 'explore':
      return capabilityConfig.explore
    default:
      return false
  }
}

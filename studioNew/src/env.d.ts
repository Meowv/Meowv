/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute API origin when deployed cross-origin; empty means same-origin. */
  readonly VITE_API_URL?: string
  /** Optional legacy service base for Adapt capabilities; empty means unavailable. */
  readonly VITE_LEGACY_API_BASE?: string
  /** Defaults to false. */
  readonly VITE_ENABLE_REMOTE_WIDGETS?: string
  /** Defaults to true. */
  readonly VITE_ENABLE_EXPLORE?: string
  /** Empty means "follow the server's /auth/config". */
  readonly VITE_ENABLE_REGISTRATION?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

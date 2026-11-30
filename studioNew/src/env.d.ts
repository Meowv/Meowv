/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute API origin when deployed cross-origin; empty means same-origin. */
  readonly VITE_API_URL?: string
  /** Defaults to true. */
  readonly VITE_ENABLE_EXPLORE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

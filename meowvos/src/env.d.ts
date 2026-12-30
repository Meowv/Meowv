/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_WALLPAPER_KEY?: string;
  /** 跨域部署时的 API 绝对 origin；为空表示同源。 */
  readonly VITE_API_URL?: string;
  /** 默认为 true。 */
  readonly VITE_ENABLE_EXPLORE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

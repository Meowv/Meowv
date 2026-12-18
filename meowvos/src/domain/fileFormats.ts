// 文件名分类和应用声明共用后缀，内容解码仍由各功能单独校验。
export const MERMAID_EXTENSIONS = ['mermaid.json', 'mmd', 'mermaid'] as const;
export const imageMime = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
} as const;

export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mkd', 'mdown', 'txt'] as const;
export const TEXT_EXTENSIONS = [
  'txt',
  'log',
  'json',
  'jsonc',
  'yaml',
  'yml',
  'xml',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'vue',
  'svelte',
  'py',
  'java',
  'cs',
  'go',
  'rs',
  'c',
  'h',
  'cpp',
  'hpp',
  'sh',
  'zsh',
  'sql',
  'ini',
  'conf',
  'config',
  'env',
  'key',
  'webmanifest',
] as const;
export const IMAGE_EXTENSIONS = [
  ...Object.keys(imageMime),
  'bmp',
  'heic',
  'heif',
  'psd',
  'svg',
  'tif',
  'tiff',
] as const;
export const AUDIO_EXTENSIONS = ['aac', 'flac', 'm4a', 'mp3', 'ogg', 'wav'] as const;
export const VIDEO_EXTENSIONS = ['m4v', 'mov', 'mp4', 'ogv', 'webm'] as const;
export const OFFICE_EXTENSIONS = ['csv', 'docx', 'pptx', 'xlsx'] as const;
export const PDF_EXTENSIONS = ['pdf'] as const;
export const DRAW_EXTENSIONS = ['excalidraw'] as const;
export const MIND_EXTENSIONS = ['mind'] as const;
export const BOOK_EXTENSIONS = ['azw3', 'cbz', 'epub', 'fb2', 'mobi'] as const;
export const SQLITE_EXTENSIONS = ['db', 'sqlite', 'sqlite3', 'db3'] as const;

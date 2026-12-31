// 文件名分类和应用声明共用后缀，内容解码仍由各功能单独校验。
export const MERMAID_EXTENSIONS = ['mmd', 'mermaid'] as const;
export const imageMime = {
  psd: 'image/vnd.adobe.photoshop',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
} as const;

export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mkd', 'mdown'] as const;
export const IMAGE_EXTENSIONS = [...Object.keys(imageMime)] as const;
// 只作为源码查看，不交给浏览器渲染页面或执行样式表。
export const markupSourceExtensions = new Set(['html', 'htm', 'xhtml', 'xsl', 'xslt']);
export const OFFICE_EXTENSIONS = ['csv', 'docx', 'pptx', 'xlsx'] as const;
export const SQLITE_EXTENSIONS = ['db', 'sqlite', 'sqlite3', 'db3'] as const;

export const previewNames = new Set([
  'dockerfile',
  'readme',
  'license',
  'makefile',
  '.gitignore',
  '.editorconfig',
]);
export const textMimeAliases: Record<string, string> = {
  csv: 'application/vnd.ms-excel',
  ts: 'video/mp2t',
  srt: 'application/x-subrip',
};
export const mediaKind = {
  flac: { mime: 'audio/flac', media: 'audio' },
  aac: { mime: 'audio/aac', media: 'audio' },
  mov: { mime: 'video/quicktime', media: 'video' },
  m4v: { mime: 'video/mp4', media: 'video' },
  mp4: { mime: 'video/mp4', media: 'video' },
  webm: { mime: 'video/webm', media: 'video' },
  mp3: { mime: 'audio/mpeg', media: 'audio' },
  wav: { mime: 'audio/wav', media: 'audio' },
  m4a: { mime: 'audio/mp4', media: 'audio' },
  ogg: { mime: 'audio/ogg', media: 'audio' },
  oga: { mime: 'audio/ogg', media: 'audio' },
  opus: { mime: 'audio/ogg', media: 'audio' },
} as const;

export const sourceExtensions = new Set([
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'sh',
  'fish',
  'zsh',
  'bash',
  'ps1',
  'bat',
  'cmd',
  'vbs',
  'py',
  'rb',
  'php',
  'pl',
  'lua',
  'vue',
  'svelte',
  'dart',
  'scala',
  'r',
  'toml',
  'dockerfile',
  'graphql',
  'proto',
  'properties',
  'ini',
  'conf',
  'config',
  'diff',
  'patch',
  'gradle',
  'kts',
  'csproj',
  'fs',
  'fsx',
  'hxx',
  'cc',
  'cxx',
]);
export const textExtensions = new Set([
  ...sourceExtensions,
  ...markupSourceExtensions,
  'log',
  'csv',
  'tsv',
  'json',
  'jsonc',
  'ndjson',
  'jsonl',
  'srt',
  'vtt',
  'sln',
  'props',
  'targets',
  'xml',
  'yaml',
  'yml',
  ...MARKDOWN_EXTENSIONS,
  ...MERMAID_EXTENSIONS,
  'txt',
  'css',
  'scss',
  'less',
  'cs',
  'c',
  'h',
  'cpp',
  'hpp',
  'java',
  'kt',
  'rs',
  'go',
  'swift',
  'sql',
  'rst',
  'adoc',
]);

export const publicationMime = {
  epub: 'application/epub+zip',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
} as const;
export const documentTypes = {
  epub: [publicationMime.epub, 'application/zip'],
  odt: [publicationMime.odt, 'application/zip'],
  ods: [publicationMime.ods, 'application/zip'],
  odp: [publicationMime.odp, 'application/zip'],
  cbz: [
    'application/vnd.comicbook+zip',
    'application/x-cbz',
    'application/zip',
    'application/x-zip-compressed',
  ],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
  ],
  pptx: [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
  ],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip'],
  zip: ['application/zip', 'application/x-zip-compressed'],
};

export type ArchiveFormat = keyof typeof documentTypes | PackedFormat;
export const TEXT_EXTENSIONS = [...textExtensions, 'html', 'htm', 'env', 'key', 'webmanifest'];
const mediaEntries = Object.entries(mediaKind);
export const AUDIO_EXTENSIONS = mediaEntries
  .filter(([, v]) => v.media === 'audio')
  .map(([name]) => name);
export const VIDEO_EXTENSIONS = [
  ...mediaEntries.filter(([, v]) => v.media === 'video').map(([name]) => name),
  'ogv',
];

export const packedTypes = {
  tar: ['application/x-tar'],
  gz: ['application/gzip', 'application/x-gzip'],
  tgz: [
    'application/gzip',
    'application/x-gzip',
    'application/x-compressed-tar',
    'application/x-tar',
  ],
  '7z': ['application/x-7z-compressed'],
  rar: ['application/vnd.rar', 'application/x-rar-compressed', 'application/x-rar'],
};
export type PackedFormat = keyof typeof packedTypes;
export function isPacked(format: string): format is PackedFormat {
  return Object.hasOwn(packedTypes, format);
}
export function archiveName(name: string) {
  const ext = name.toLowerCase().split('.').pop()!;
  return name.includes('.') && (ext === 'zip' || isPacked(ext));
}
export const legacyTypes = {
  doc: ['application/msword'],
  xls: ['application/vnd.ms-excel'],
  ppt: ['application/vnd.ms-powerpoint'],
  mobi: ['application/x-mobipocket-ebook', 'application/vnd.amazon.ebook'],
  azw3: [
    'application/vnd.amazon.ebook',
    'application/x-mobipocket-ebook',
    'application/x-mobi8-ebook',
  ],
  sqlite: [
    'application/vnd.sqlite3',
    'application/x-sqlite3',
    'application/x-sqlite',
    'application/sqlite3',
  ],
};
export type LegacyFormat = keyof typeof legacyTypes;

import { MARKDOWN_EXTENSIONS, MERMAID_EXTENSIONS } from '@/domain/fileFormats';

const languages: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  rb: 'ruby',
  sh: 'bash',
  zsh: 'bash',
  cs: 'csharp',
  rs: 'rust',
  kt: 'kotlin',
  h: 'c',
  hpp: 'cpp',
  cc: 'cpp',
  yml: 'yaml',
  vue: 'xml',
  svelte: 'xml',
  html: 'xml',
  htm: 'xml',
  xhtml: 'xml',
  xsl: 'xml',
  xslt: 'xml',
  toml: 'ini',
  pl: 'perl',
};
export function richFormat(name: string) {
  const ext = name.toLowerCase().split('.').pop()!;
  if (MARKDOWN_EXTENSIONS.some((x) => x === ext)) return 'markdown';
  if (MERMAID_EXTENSIONS.some((x) => x === ext)) return 'mermaid';
  if (Object.hasOwn(languages, ext)) return languages[ext]!;
  if (
    [
      'css',
      'scss',
      'c',
      'cpp',
      'java',
      'go',
      'swift',
      'sql',
      'xml',
      'yaml',
      'php',
      'bash',
      'ini',
      'diff',
      'lua',
      'graphql',
    ].includes(ext)
  )
    return ext;
}

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';
export function encodingOf(bytes: Uint8Array): TextEncoding {
  if (bytes[0] === 255 && bytes[1] === 254) return 'utf-16le';
  if (bytes[0] === 254 && bytes[1] === 255) return 'utf-16be';
  return 'utf-8';
}

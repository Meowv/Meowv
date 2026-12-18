import { FileFailure } from '@/domain/file';

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';
export type FileEncoding = TextEncoding | 'utf-8-bom';

export function encodingOf(bytes: Uint8Array): TextEncoding {
  if (bytes[0] === 255 && bytes[1] === 254) return 'utf-16le';
  if (bytes[0] === 254 && bytes[1] === 255) return 'utf-16be';
  return 'utf-8';
}

export async function readText(file: Blob, allowUtf16 = false) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const codec = allowUtf16 ? encodingOf(bytes) : 'utf-8';
  const encoding: FileEncoding =
    codec === 'utf-8' && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191
      ? 'utf-8-bom'
      : codec;
  try {
    const text = new TextDecoder(codec, { fatal: true }).decode(bytes);
    if (text.includes('\0')) throw new FileFailure('unsupported');
    return { text, encoding };
  } catch {
    throw new FileFailure('unsupported');
  }
}

export function markdownBlob(text: string, encoding: FileEncoding = 'utf-8') {
  if (encoding === 'utf-8' || encoding === 'utf-8-bom')
    return new Blob([encoding === 'utf-8-bom' ? '\ufeff' : '', text], {
      type: 'text/markdown;charset=utf-8',
    });
  const bytes = new DataView(new ArrayBuffer(2 + text.length * 2));
  const little = encoding === 'utf-16le';
  bytes.setUint16(0, 0xfeff, little);
  for (let i = 0; i < text.length; i++) bytes.setUint16(2 + i * 2, text.charCodeAt(i), little);
  return new Blob([bytes], { type: 'text/markdown;charset=' + encoding });
}

import { defaultT } from '@/i18n';
export type UrlScope = 'component' | 'full';
export type HexFormat = 'spaced' | 'compact' | 'prefixed' | 'escaped';
export interface ConvertOptions {
  urlSafe?: boolean;
  urlScope?: UrlScope;
  hexFormat?: HexFormat;
}

function bytesToBinary(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
  }
  return parts.join('');
}

function toUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(defaultT('tools.encoding-converter.decodedDataIsnTValidUtf'));
  }
}

function encodeBase64(value: string, urlSafe: boolean): string {
  const encoded = btoa(bytesToBinary(new TextEncoder().encode(value)));
  return urlSafe ? encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : encoded;
}

function decodeBase64(value: string, urlSafe: boolean): string {
  let normalized = value.replace(/\s+/g, '');
  if (urlSafe || /[-_]/.test(normalized)) {
    normalized = normalized.replace(/-/g, '+').replace(/_/g, '/');
  }
  if (!normalized) return '';
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized))
    throw new Error(defaultT('tools.encoding-converter.invalidBase64Characters'));
  if (normalized.replace(/=+$/, '').length % 4 === 1)
    throw new Error(defaultT('tools.encoding-converter.invalidBase64LengthOrPadding'));
  if (normalized.includes('=') && normalized.length % 4 !== 0) {
    throw new Error(defaultT('tools.encoding-converter.incorrectNumberOfBase64PaddingCharacters'));
  }
  if (!normalized.includes('=')) normalized += '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(normalized);
    return toUtf8(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch (error) {
    if (error instanceof Error && error.message.includes('UTF-8')) throw error;
    throw new Error(defaultT('tools.encoding-converter.invalidBase64CheckCharactersAndPadding'));
  }
}

function encodeUnicode(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const codeUnit = value.charCodeAt(i);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const low = value.charCodeAt(i + 1);
      if (!(low >= 0xdc00 && low <= 0xdfff))
        throw new Error(
          defaultT('tools.encoding-converter.unpairedHighSurrogateAtCharacter', {
            position: i + 1,
          }),
        );
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      const high = value.charCodeAt(i - 1);
      if (!(high >= 0xd800 && high <= 0xdbff))
        throw new Error(
          defaultT('tools.encoding-converter.unpairedLowSurrogateAtCharacter', { position: i + 1 }),
        );
    }
    result += `\\u${codeUnit.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return result;
}

export function decodeUnicode(value: string): string {
  let out = '';
  let offset = 0;
  while (offset < value.length) {
    if (value[offset] !== '\\' || (value[offset + 1] !== 'u' && value[offset + 1] !== 'U')) {
      out += value[offset];
      offset++;
      continue;
    }
    const remaining = value.slice(offset);
    const brace = remaining.match(/^\\u\{([\da-fA-F]{1,6})\}/);
    const long = remaining.match(/^\\U([\da-fA-F]{8})/);
    const unit = remaining.match(/^\\u([\da-fA-F]{4})/);
    const failAt = (msg: string): never => {
      throw new Error(
        defaultT('tools.encoding-converter.nearCharacter', { position: offset + 1, msg }),
      );
    };
    if (brace || long) {
      const match = (brace ?? long)!;
      const cp = parseInt(match[1]!, 16);
      if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff))
        failAt(defaultT('tools.encoding-converter.unicodeCodePointOutOfRange'));
      out += String.fromCodePoint(cp);
      offset += match[0].length;
      continue;
    }
    if (!unit) failAt(defaultT('tools.encoding-converter.invalidUnicodeEscapeExpectedUxxxxOr'));
    const code = parseInt(unit![1], 16);
    if (code >= 0xd800 && code <= 0xdbff) {
      const lowMatch = remaining.slice(unit![0].length).match(/^\\u([\da-fA-F]{4})/);
      const low = lowMatch ? parseInt(lowMatch[1]!, 16) : NaN;
      if (!(low >= 0xdc00 && low <= 0xdfff))
        failAt(defaultT('tools.encoding-converter.missingLowSurrogateAfterHighSurrogate'));
      out += String.fromCodePoint(0x10000 + (code - 0xd800) * 0x400 + (low - 0xdc00));
      offset += unit![0].length + lowMatch![0].length;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff)
      failAt(defaultT('tools.encoding-converter.unpairedLowSurrogate'));
    out += String.fromCharCode(code);
    offset += unit![0].length;
  }
  return out;
}

const htmlEncodeMap: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function decodeHtml(value: string) {
  return value.replace(
    /&(?:#(?:[xX]([\da-fA-F]+)|(\d+))|([A-Za-z][A-Za-z0-9]+));/g,
    (entity, hexDigits: string | undefined, decDigits: string | undefined) => {
      if (!hexDigits && !decDigits) {
        // textarea 为 RCDATA 元素：innerHTML 只解析字符引用，不创建标签或执行脚本
        const decoder = document.createElement('textarea');
        decoder.innerHTML = entity;
        return decoder.value;
      }
      const cp = parseInt(hexDigits ?? decDigits ?? '', hexDigits ? 16 : 10);
      if (!Number.isFinite(cp) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) || cp === 0) {
        throw new Error(
          defaultT('tools.encoding-converter.htmlNumericEntityIsOutsideThe', { entity }),
        );
      }
      return String.fromCodePoint(cp);
    },
  );
}

function decodeHex(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const cleaned = trimmed.replace(/\\x|0x/gi, '').replace(/[,\s:]+/g, '');
  if (!/^[\da-f]*$/i.test(cleaned))
    throw new Error(defaultT('tools.encoding-converter.invalidHexadecimalCharacter'));
  const normalized = cleaned;
  if (normalized.length % 2 !== 0)
    throw new Error(defaultT('tools.encoding-converter.hexRequiresCompleteBytePairsFound'));
  const bytes = Uint8Array.from(normalized.match(/../g) ?? [], (h) => parseInt(h, 16));
  return toUtf8(bytes);
}

export function convert(
  text: string,
  mode: string,
  decode = false,
  options: ConvertOptions = {},
): string {
  if (mode === 'URL') {
    const full = options.urlScope === 'full';
    if (decode) {
      try {
        return full ? decodeURI(text) : decodeURIComponent(text);
      } catch {
        throw new Error(defaultT('tools.encoding-converter.incompletePercentEscapeInUrlE'));
      }
    }
    return full ? encodeURI(text) : encodeURIComponent(text);
  }
  if (mode === 'Unicode') return decode ? decodeUnicode(text) : encodeUnicode(text);
  if (mode === 'HTML') {
    return decode ? decodeHtml(text) : text.replace(/[&<>"']/g, (c) => htmlEncodeMap[c]!);
  }
  if (!decode) {
    const bytes = new TextEncoder().encode(text);
    if (mode === 'Hex') {
      const list = Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0'));
      switch (options.hexFormat ?? 'compact') {
        case 'spaced':
          return list.join(' ');
        case 'prefixed':
          return list.map((b) => `0x${b}`).join(' ');
        case 'escaped':
          return list.map((b) => `\\x${b}`).join('');
        default:
          return list.join('');
      }
    }
    return encodeBase64(text, !!options.urlSafe);
  }
  if (mode === 'Hex') return decodeHex(text);
  return decodeBase64(text, !!options.urlSafe);
}

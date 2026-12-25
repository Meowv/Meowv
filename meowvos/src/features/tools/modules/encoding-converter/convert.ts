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
    throw new Error('解码结果不是有效的 UTF-8 文本（可能是二进制数据）');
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
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new Error('Base64 含有非法字符');
  if (normalized.replace(/=+$/, '').length % 4 === 1) throw new Error('Base64 长度或填充无效');
  if (normalized.includes('=') && normalized.length % 4 !== 0) {
    throw new Error('Base64 填充 “=” 数量不正确');
  }
  if (!normalized.includes('=')) normalized += '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(normalized);
    return toUtf8(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch (error) {
    if (error instanceof Error && error.message.includes('UTF-8')) throw error;
    throw new Error('Base64 内容无效，请检查字符与填充');
  }
}

function encodeUnicode(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const codeUnit = value.charCodeAt(i);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const low = value.charCodeAt(i + 1);
      if (!(low >= 0xdc00 && low <= 0xdfff))
        throw new Error(`第 ${i + 1} 个字符存在未配对的高代理项`);
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      const high = value.charCodeAt(i - 1);
      if (!(high >= 0xd800 && high <= 0xdbff))
        throw new Error(`第 ${i + 1} 个字符存在未配对的低代理项`);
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
      throw new Error(`第 ${offset + 1} 个字符附近${msg}`);
    };
    if (brace || long) {
      const match = (brace ?? long)!;
      const cp = parseInt(match[1]!, 16);
      if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) failAt('的 Unicode 码点超出有效范围');
      out += String.fromCodePoint(cp);
      offset += match[0].length;
      continue;
    }
    if (!unit) failAt('的 Unicode 转义格式无效（应为 \\uXXXX 或 \\u{...}）');
    const code = parseInt(unit![1], 16);
    if (code >= 0xd800 && code <= 0xdbff) {
      const lowMatch = remaining.slice(unit![0].length).match(/^\\u([\da-fA-F]{4})/);
      const low = lowMatch ? parseInt(lowMatch[1]!, 16) : NaN;
      if (!(low >= 0xdc00 && low <= 0xdfff)) failAt('的高代理项后缺少对应低代理项');
      out += String.fromCodePoint(0x10000 + (code - 0xd800) * 0x400 + (low - 0xdc00));
      offset += unit![0].length + lowMatch![0].length;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) failAt('存在未配对的低代理项');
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
        throw new Error(`HTML 数字实体 ${entity} 超出有效 Unicode 范围`);
      }
      return String.fromCodePoint(cp);
    },
  );
}

function decodeHex(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const cleaned = trimmed.replace(/\\x|0x/gi, '').replace(/[,\s:]+/g, '');
  if (!/^[\da-f]*$/i.test(cleaned)) throw new Error('Hex 包含非十六进制字符');
  const normalized = cleaned;
  if (normalized.length % 2 !== 0) throw new Error('Hex 必须由完整的两位字节组成（当前为奇数位）');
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
        throw new Error('URL 含有不完整的百分号转义序列（如单独的 “%”）');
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

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function hex(r: number, g: number, b: number) {
  return (
    '#' + [r, g, b].map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('')
  );
}

export function hexWithAlpha(r: number, g: number, b: number, a: number) {
  const base = hex(r, g, b);
  return a < 1
    ? base +
        Math.round(clamp(a, 0, 1) * 255)
          .toString(16)
          .padStart(2, '0')
    : base;
}

export function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn),
    min = Math.min(rn, gn, bn);
  const l = (max + min) / 2,
    d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = d
    ? max === rn
      ? ((gn - bn) / d + 6) % 6
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4
    : 0;
  return { h: h * 60, s, l };
}

export function hslToRgb(h: number, s: number, l: number) {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * clamp(s, 0, 1);
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const seg = Math.floor(hue / 60) % 6;
  const pair: [number, number, number] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][seg] as [number, number, number];
  return {
    r: Math.round((pair[0] + m) * 255),
    g: Math.round((pair[1] + m) * 255),
    b: Math.round((pair[2] + m) * 255),
  };
}

export function rgbToHsv(r: number, g: number, b: number) {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn),
    min = Math.min(rn, gn, bn);
  const d = max - min;
  const h = d
    ? max === rn
      ? ((gn - bn) / d + 6) % 6
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4
    : 0;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}

export function rgbToCmyk(r: number, g: number, b: number) {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  return {
    c: ((1 - rn - k) / (1 - k)) * 100,
    m: ((1 - gn - k) / (1 - k)) * 100,
    y: ((1 - bn - k) / (1 - k)) * 100,
    k: k * 100,
  };
}

export function parseColor(input: string): Rgba | null {
  const value = input.trim();
  const hexMatch = value.match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i);
  if (hexMatch) {
    let raw = hexMatch[1]!;
    if (raw.length <= 4) raw = [...raw].map((c) => c + c).join('');
    const r = parseInt(raw.slice(0, 2), 16),
      g = parseInt(raw.slice(2, 4), 16),
      b = parseInt(raw.slice(4, 6), 16);
    const a = raw.length === 8 ? parseInt(raw.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a: Math.round(a * 100) / 100 };
  }
  const fn = value.match(/^(rgba?|hsla?)\s*\(([^)]*)\)$/i);
  if (!fn) return null;
  const tokens = fn[2]!.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?%?/gi);
  if (!tokens || (tokens.length !== 3 && tokens.length !== 4)) return null;
  const nums = tokens.map((t) => parseFloat(t));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const alpha = tokens[3]?.endsWith('%') ? nums[3]! / 100 : (nums[3] ?? 1);
  if (alpha < 0 || alpha > 1) return null;
  if (fn[1]!.toLowerCase().startsWith('rgb')) {
    const channel = (i: number) => (tokens[i]!.endsWith('%') ? (nums[i]! / 100) * 255 : nums[i]!);
    const r = channel(0),
      g = channel(1),
      b = channel(2);
    if (r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255) return null;
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: alpha };
  }
  const [h, s, l] = nums;
  if (s! < 0 || s! > 100 || l! < 0 || l! > 100) return null;
  const rgb = hslToRgb(h!, s! / 100, l! / 100);
  return { ...rgb, a: alpha };
}

const pct = (n: number) => Math.round(n * 100) + '%';
const clean = (n: number, digits = 1) => String(Number(n.toFixed(digits)));

export function formatColorFormats(r: number, g: number, b: number, a = 1) {
  const alpha = clean(clamp(a, 0, 1), 2);
  const hsl = rgbToHsl(r, g, b),
    hsv = rgbToHsv(r, g, b),
    cmyk = rgbToCmyk(r, g, b);
  const hslH = String(Math.round(hsl.h)),
    hsvH = String(Math.round(hsv.h));
  const formats = [
    { label: 'HEX', value: hexWithAlpha(r, g, b, a) },
    { label: 'RGBA', value: `rgba(${r}, ${g}, ${b}, ${alpha})` },
    { label: 'HSLA', value: `hsla(${hslH}, ${pct(hsl.s)}, ${pct(hsl.l)}, ${alpha})` },
    { label: 'RGB', value: `rgb(${r}, ${g}, ${b})` },
    { label: 'HSL', value: `hsl(${hslH}, ${pct(hsl.s)}, ${pct(hsl.l)})` },
    { label: 'HSV', value: `hsv(${hsvH}, ${pct(hsv.s)}, ${pct(hsv.v)})` },
    {
      label: 'CMYK',
      value: `cmyk(${clean(cmyk.c)}%, ${clean(cmyk.m)}%, ${clean(cmyk.y)}%, ${clean(cmyk.k)}%)`,
    },
  ];
  return formats;
}

/** 兼容旧调用：索引 0=HEX、1=RGBA、2=HSLA；支持三位/八位 HEX 与 rgb()/hsl() 字符串。 */
export function colors(value: string, alpha: number) {
  const parsed = parseColor(value);
  if (!parsed) return [];
  return formatColorFormats(parsed.r, parsed.g, parsed.b, alpha).map((item) => item.value);
}

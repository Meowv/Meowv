export function hex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}
export function colors(value: string, alpha: number) {
  if (!/^#[\da-f]{6}$/i.test(value)) return [];
  const rgb = value
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16));
  const [r, g, b] = rgb.map((x) => x / 255);
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b),
    l = v - d / 2;
  const h = Math.round(
    d
      ? ((v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360
      : 0,
  );
  const pct = (n: number) => Math.round(n * 100) + '%';
  return [
    value +
      (alpha === 1
        ? ''
        : Math.round(255 * alpha)
            .toString(16)
            .padStart(2, '0')),
    'rgba(' + rgb.join(', ') + ', ' + alpha + ')',
    'hsla(' + [h, pct(d ? d / (1 - Math.abs(2 * l - 1)) : 0), pct(l), alpha].join(', ') + ')',
    'HSV ' + [h, pct(v ? d / v : 0), pct(v)].join(', '),
    'CMYK ≈ ' + [...[r, g, b].map((x) => (v ? 1 - x / v : 0)), 1 - v].map(pct).join(', '),
  ];
}

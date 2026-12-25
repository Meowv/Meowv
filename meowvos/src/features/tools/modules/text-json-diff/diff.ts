export function diff(left: string, right: string) {
  const a = left.split('\n'),
    b = right.split('\n');
  if (Math.max(a.length, b.length) > 10000 || a.length * b.length > 4000000)
    throw Error('内容过长，请分段比较');
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i][j] =
        a[i] === b[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const rows: { line: number; old?: string; next?: string }[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || lengths[i + 1][j] >= lengths[i][j + 1]))
      rows.push({ line: i + 1, old: a[i++] });
    else rows.push({ line: j + 1, next: b[j++] });
  }
  return rows;
}

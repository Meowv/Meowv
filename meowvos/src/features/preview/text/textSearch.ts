// 只把上段尚未匹配的末尾带到下一段，保持与整篇 indexOf 相同的非重叠顺序。
export function* searchSegments(pages: readonly string[], query: string) {
  const offsets: number[] = [];
  if (!query) return offsets;
  let tail = '',
    base = 0;
  for (const page of pages) {
    const text = tail + page;
    let start = 0;
    for (;;) {
      const pos = text.indexOf(query, start);
      if (pos === -1) break;
      offsets.push(base + pos);
      if (offsets.length === 10001) return offsets;
      start = pos + query.length;
    }
    const consumed = Math.max(start, text.length - query.length + 1);
    base += consumed;
    tail = text.slice(consumed);
    yield;
  }
  return offsets;
}

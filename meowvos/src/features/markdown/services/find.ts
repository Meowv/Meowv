export interface FindHit {
  start: number;
  end: number;
  index: number;
  total: number;
}

// 对齐 textarea 的 UTF-16 下标。İ 默认转小写会展开为 i + 组合点，错开后面的选区。
function foldCase(value: string) {
  return value.replaceAll('İ', 'i').toLowerCase();
}

export function nextMatch(value: string, term: string, from: number): FindHit | undefined {
  if (!term || term.length > value.length) return;
  const text = foldCase(value);
  const query = foldCase(term);
  const first = text.indexOf(query);
  if (first < 0) return;
  let start = first;
  let index = 0;
  let total = 0;
  for (let pos = first; pos !== -1; pos = text.indexOf(query, pos + query.length)) {
    total++;
    if (!index && pos >= from) {
      start = pos;
      index = total;
    }
  }
  return { start, end: start + query.length, index: index || 1, total };
}

/** 按排版后的行定位。逻辑上的一行可能折成很多屏。 */
export function revealMatch(input: HTMLTextAreaElement, mirror: HTMLElement, hit: FindHit) {
  if (!input.clientWidth || !input.clientHeight) return;
  if (input.selectionStart !== hit.start || input.selectionEnd !== hit.end) return;
  // 分栏宽度保留小数，再扣除边框与滚动条。少半像素就可能让长段落多折好几行。
  const style = getComputedStyle(input);
  const width = parseFloat(style.width) - (input.offsetWidth - input.clientWidth);
  if (!(width > 0)) return;
  mirror.style.width = width + 'px';
  if (mirror.textContent !== input.value) mirror.textContent = input.value;
  const node = mirror.firstChild;
  if (!(node instanceof Text) || hit.end > node.length) return;
  const range = document.createRange();
  range.setStart(node, hit.start);
  range.setEnd(node, hit.end);
  const bounds = mirror.getBoundingClientRect();
  const selection = range.getBoundingClientRect();
  if (!bounds.width || !selection.height) return;
  const scale = bounds.width / width;
  const margin = (parseFloat(style.lineHeight) || 0) / 2;
  const top = Math.max(0, Math.floor((selection.top - bounds.top) / scale - margin));
  const bottom = Math.ceil((selection.bottom - bounds.top) / scale + margin);
  if (top < input.scrollTop || bottom - top > input.clientHeight) input.scrollTop = top;
  else if (bottom > input.scrollTop + input.clientHeight)
    input.scrollTop = bottom - input.clientHeight;
}

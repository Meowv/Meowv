import { csvParseRows, tsvParseRows } from 'd3';

// 只在完整记录处截断，防止把跨段的引号或字段当作一行的结尾。
export function tableSample(name: string, text: string, complete: boolean) {
  const separator = /\.tsv$/i.test(name) ? '\t' : ',';
  let end = 0,
    quoted = false,
    rows = 0,
    cells = 0,
    columns = 1;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (c === separator) columns++;
      if (c === '\n' || c === '\r' || (c === undefined && complete)) {
        if (columns > 64 || cells + columns > 6000 || rows >= 500) break;
        if (c === '\r' && text[i + 1] === '\n') i++;
        end = Math.min(i + 1, text.length);
        rows++;
        cells += columns;
        columns = 1;
      }
    }
  }
  if (!end) return;
  const data = (separator === '\t' ? tsvParseRows : csvParseRows)(text.slice(0, end));
  if (
    !data.length ||
    data.length > 500 ||
    data.some((row) => row.length > 64) ||
    data.reduce((n, r) => n + r.length, 0) > 6000
  )
    return;
  return { rows: data, sampled: !complete || end < text.length };
}

export function uncomment(text: string) {
  let result = '',
    quoted = false,
    comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (!quoted && c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
      result += ' ';
    } else if (!quoted && c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) return '';
      i = end + 1;
      result += ' ';
    } else {
      if (!quoted && !/\s/.test(c)) {
        if (comma >= 0 && (c === '}' || c === ']')) result = result.slice(0, comma);
        comma = c === ',' ? result.length : -1;
      }
      result += c;
      if (c === '"') quoted = !quoted;
      else if (quoted && c === '\\') result += text[++i] ?? '';
    }
  }
  return result;
}

export function subtitles(text: string) {
  const rows: string[][] = [];
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const index = lines[0]?.includes('-->') ? 0 : 1;
    const match =
      /^((?:\d{2,}:)?[0-5]\d:[0-5]\d[.,]\d{3})\s+-->\s+((?:\d{2,}:)?[0-5]\d:[0-5]\d[.,]\d{3})(?:\s.*)?$/.exec(
        lines[index] ?? '',
      );
    if (!match) {
      if (!block.trim() || /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(block)) continue;
      return;
    }
    rows.push([match[1]!, match[2]!, lines.slice(index + 1).join('\n')]);
    if (rows.length > 500) return;
  }
  if (rows.length) return { rows };
}

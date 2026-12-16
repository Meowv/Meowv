import type { ChatMention } from '@/core/api/types';

export interface ChatDraft {
  content: string;
  mentions: ChatMention[];
}
export interface MarkdownSelection extends ChatDraft {
  start: number;
  end: number;
}
export interface TextEdit {
  from: number;
  to: number;
  text: string;
}
export function editMarkdown(
  value: MarkdownSelection,
  edits: TextEdit[],
  start: number,
  end = start,
): MarkdownSelection {
  const ordered = [...edits].sort((a, b) => a.from - b.from);
  let cursor = 0;
  let content = '';
  for (const edit of ordered) {
    if (edit.from < cursor || edit.to < edit.from || edit.to > value.content.length)
      throw new Error('Invalid Markdown edit range');
    content += value.content.slice(cursor, edit.from) + edit.text;
    cursor = edit.to;
  }
  content += value.content.slice(cursor);
  const mentions = value.mentions.flatMap((mention) => {
    const end = mention.start + mention.length;
    if (
      ordered.some(
        (edit) =>
          (edit.from < end && edit.to > mention.start) ||
          (edit.from === edit.to && edit.from > mention.start && edit.from < end),
      )
    )
      return [];
    const shift = ordered
      .filter((edit) => edit.to <= mention.start)
      .reduce((total, edit) => total + edit.text.length - (edit.to - edit.from), 0);
    return [{ ...mention, start: mention.start + shift }];
  });
  return { content, mentions, start, end };
}
export function markdownCodeAt(content: string, caret: number): boolean {
  const lines = content.slice(0, caret).split('\n');
  let fence = '';
  let inline = '';
  for (const line of lines) {
    const block = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1];
    if (block) {
      if (!fence) fence = block;
      else if (
        block[0] === fence[0] &&
        block.length >= fence.length &&
        /^\s*$/.test(line.slice(line.indexOf(block) + block.length))
      )
        fence = '';
      inline = '';
      continue;
    }
    if (fence) continue;
    if (!line.trim()) inline = '';
    for (let index = 0; index < line.length; index++) {
      if (line[index] === '\\') {
        index++;
        continue;
      }
      if (line[index] !== '`') continue;
      const run = line.slice(index).match(/^`+/)![0];
      if (!inline) inline = run;
      else if (inline === run) inline = '';
      index += run.length - 1;
    }
  }
  return !!fence || !!inline;
}
export function markdownEnter(value: MarkdownSelection, soft = false): MarkdownSelection | null {
  if (soft || markdownCodeAt(value.content, value.start)) {
    return editMarkdown(value, [{ from: value.start, to: value.end, text: '\n' }], value.start + 1);
  }
  const from = value.start > 0 ? value.content.lastIndexOf('\n', value.start - 1) + 1 : 0;
  const before = value.content.slice(from, value.start);
  const indent = before.match(/^[\t ]*/)![0];
  const quote = before.slice(indent.length).match(/^(?:> ?)+/)?.[0] ?? '';
  const body = before.slice(indent.length + quote.length);
  const empty =
    value.start === value.end &&
    (value.content[value.end] === '\n' || value.end === value.content.length);
  const list = body.match(/^([\t ]*)([-+*]|(\d+)([.)])) (.*)$/);
  if (list) {
    const marker = indent.length + quote.length;
    if (!list[5]!.trim() && empty)
      return editMarkdown(
        value,
        [{ from: from + marker, to: value.start, text: '' }],
        from + marker,
      );
    const prefix =
      indent + quote + list[1]! + (list[3] ? `${Number(list[3]) + 1}${list[4]}` : list[2]) + ' ';
    return editMarkdown(
      value,
      [{ from: value.start, to: value.end, text: '\n' + prefix }],
      value.start + prefix.length + 1,
    );
  }
  if (quote) {
    if (!body.trim() && empty)
      return editMarkdown(
        value,
        [{ from: from + indent.length, to: value.start, text: '' }],
        from + indent.length,
      );
    const prefix = indent + quote;
    return editMarkdown(
      value,
      [{ from: value.start, to: value.end, text: '\n' + prefix }],
      value.start + prefix.length + 1,
    );
  }
  return null;
}

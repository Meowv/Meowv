import { defaultT } from '@/i18n';
import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';
import { isNoteId } from '@/domain/note';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';

const cache = new Map<string, string>();
let markdown: MarkdownIt | undefined;

function renderer() {
  if (markdown) return markdown;
  const instance = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable('table');
  const validate = instance.validateLink;
  instance.validateLink = (value) =>
    value.startsWith('attachment:') ? isNoteId(value.slice(11)) : validate(value);
  instance.core.ruler.after('inline', 'note-tasks', (state) => {
    for (let index = 2; index < state.tokens.length; index++) {
      const block = state.tokens[index];
      const first = block?.children?.[0];
      if (
        block?.type !== 'inline' ||
        first?.type !== 'text' ||
        state.tokens[index - 2]?.type !== 'list_item_open'
      )
        continue;
      const task = /^\[([ xX])\]\s+/.exec(first.content);
      if (!task) continue;
      first.content = first.content.slice(task[0].length);
      const marker = new state.Token('note_checkbox', '', 0);
      marker.meta = task[1] !== ' ';
      block.children!.unshift(marker);
    }
  });
  instance.renderer.rules.note_checkbox = (tokens, index) =>
    `<input type="checkbox" disabled ${tokens[index]?.meta ? 'checked' : ''} aria-label="${tokens[index]?.meta ? defaultT('common.completed') : defaultT('common.incomplete')}"> `;
  instance.renderer.rules.link_open = (tokens, index, options, env, self) => {
    const token = tokens[index]!;
    if (!isAllowedLinkUrl(token.attrGet('href'))) {
      token.attrs = token.attrs?.filter(([attribute]) => attribute !== 'href') ?? null;
    } else {
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
    }
    return self.renderToken(tokens, index, options);
  };
  instance.renderer.rules.image = (tokens, index) => {
    const token = tokens[index]!;
    const src = token.attrGet('src');
    const id = src?.startsWith('attachment:') ? src.slice(11) : '';
    return isNoteId(id) ? `<span data-note-image="${id}"></span>` : '';
  };
  markdown = instance;
  return instance;
}

export function renderNoteMarkdown(source: string, compact: boolean): string {
  const key = (compact ? '1' : '0') + source;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const html = DOMPurify.sanitize(renderer().render(source, { compact }), {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: compact ? ['img', 'form', 'a'] : ['img', 'form'],
    FORBID_ATTR: ['src', 'srcset'],
  });
  if (source.length < 20_000) {
    if (cache.size >= 120) cache.delete(cache.keys().next().value!);
    cache.set(key, html);
  }
  return html;
}

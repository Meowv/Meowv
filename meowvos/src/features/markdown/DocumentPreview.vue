<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref, watch } from 'vue';
import {
  parseMarkdownDocument,
  extractRelativeImagePaths,
  resolveRelativeAssetPath,
} from './services/markdown';
import type { WorkspaceFileNode } from './types/workspace';
const props = defineProps<{
  text: string;
  path?: string;
  assets?: WorkspaceFileNode[];
  reading?: boolean;
}>();
const emit = defineEmits<{ link: [target: string] }>();
const html = ref('');
const article = ref<HTMLElement>();
const content = ref<HTMLElement>();
watch(
  () => [props.text, props.path, props.assets],
  (_, __, cleanup) => {
    const urls = new Map<string, string>();
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { path, text, assets } = props;
        if (path && assets) {
          let bytes = 0;
          for (const ref of extractRelativeImagePaths(text).slice(0, 60)) {
            const target = resolveRelativeAssetPath(path, ref);
            const image = assets.find((a) => a.path === target);
            if (
              !target ||
              !image ||
              urls.has(target) ||
              !/(?:\.png|\.jpe?g|\.gif|\.webp)$/i.test(target)
            )
              continue;
            const file = await image.handle.getFile().catch(() => null);
            if (!active) return;
            if (
              file &&
              /^image\/(png|jpeg|gif|webp)$/.test(file.type) &&
              (bytes += file.size) <= 24 * 1024 ** 2
            )
              urls.set(target, URL.createObjectURL(file));
          }
        }
        const body = parseMarkdownDocument(text, {
          path,
          imageResolver: ({ resolvedPath }) => urls.get(resolvedPath ?? ''),
        }).html;
        if (!active) return;
        html.value = body;
        if (body.includes('data-mermaid-source')) {
          const { prepareRenderedExportHtml } = await import('./services/export');
          if (!active) return;
          const prepared = await prepareRenderedExportHtml(body);
          if (active) html.value = prepared.html;
        }
      } catch {
        if (active) html.value = defaultT('markdown.previewError');
      }
    }, 150);
    cleanup(() => {
      active = false;
      clearTimeout(timer);
      for (const url of urls.values()) URL.revokeObjectURL(url);
    });
  },
  { immediate: true },
);
// 仅预览添加滚动容器。原表格语义、清洗和导出 HTML 保持不变。
watch(
  [content, html],
  ([element], _, cleanup) => {
    if (!element) return;
    const blocks: HTMLElement[] = [...element.querySelectorAll('pre')];
    for (const table of element.querySelectorAll('table')) {
      const wrapper = element.ownerDocument.createElement('div');
      wrapper.className = 'preview-table';
      table.before(wrapper);
      wrapper.append(table);
      blocks.push(wrapper);
    }
    const measure = () => {
      for (const block of blocks) {
        if (block.scrollWidth > block.clientWidth) {
          block.tabIndex = 0;
          block.setAttribute('role', 'region');
          block.setAttribute(
            'aria-label',
            defaultT(block.tagName === 'PRE' ? 'markdown.scrollCode' : 'markdown.scrollTable'),
          );
        } else {
          block.removeAttribute('tabindex');
          block.removeAttribute('role');
          block.removeAttribute('aria-label');
        }
      }
    };
    measure();
    if (!blocks.length || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    cleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);
function follow(e: MouseEvent) {
  const anchor = (e.target as Element).closest('a');
  if (!anchor) return;
  const href = anchor.getAttribute('href') ?? '';
  if (/^https?:\/\//i.test(href) && !anchor.dataset.wikiLink) return;
  e.preventDefault();
  emit('link', anchor.dataset.wikiLink ?? href);
}
defineExpose({ html, article });
</script>
<template>
  <article
    ref="article"
    :class="{ reading }"
    tabindex="0"
    :aria-label="defaultT('markdown.mode.preview')"
    @click="follow"
  >
    <span v-if="!text" class="preview-hint">{{ defaultT('markdown.previewHint') }}</span>
    <div class="preview-content" ref="content" v-html="html"></div>
  </article>
</template>
<style scoped>
.preview-hint {
  color: var(--text-muted);
  font-size: 14px;
}
article {
  padding: 24px clamp(16px, 2.3cqi, 34px) 40px;
  white-space: normal;
  font-family: var(--font-system);
  font-size: 15px;
  line-height: 1.8;
  overflow-wrap: anywhere;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--surface);
  user-select: text;
}
article:focus-visible {
  box-shadow: inset 0 3px var(--meowv-os-accent);
}
article.reading {
  padding-block: 24px 40px;
  font-size: 16px;
}
.reading .preview-content {
  max-width: 46em;
  margin-inline: auto;
}
.preview-content > :deep(:first-child) {
  margin-block-start: 0;
}
article :deep(:is(h1, h2, h3, h4)) {
  margin: 1.25em 0 0.45em;
  font-weight: 650;
  line-height: 1.35;
}
article :deep(h1) {
  font-size: 2.15em;
  letter-spacing: -0.025em;
}
article :deep(h2) {
  font-size: 1.44em;
  padding-block-end: 0.35em;
  border-bottom: 1px solid var(--meowv-os-divider);
}
article :deep(h3) {
  font-size: 1.24em;
}
article :deep(img),
article :deep(.mermaid-export svg) {
  display: block;
  margin: 1em auto;
  max-width: 100%;
  height: auto;
}
article :deep(.mermaid-export) {
  background: white;
  border-radius: var(--radius-control-compact);
  overflow: hidden;
}
article :deep(p) {
  margin: 0.7em 0;
}
article :deep(a) {
  color: var(--meowv-os-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
article :deep(ul) {
  list-style: disc;
  padding-inline-start: 1.4em;
}
article :deep(ol) {
  list-style: decimal;
  padding-inline-start: 1.4em;
}
article :deep(pre),
article :deep(.preview-table) {
  overflow: auto hidden;
  overscroll-behavior-inline: contain;
  max-width: 100%;
  margin-block: 1em;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control-compact);
}
article :deep(pre) {
  padding: 12px 14px;
  white-space: pre;
  overflow-wrap: normal;
  background: var(--meowv-os-input-bg);
}
article :deep(.preview-table) {
  width: fit-content;
}
article :deep(.preview-table) {
  padding-block-start: 3px;
}
article :deep(:is(pre, .preview-table):focus-visible) {
  background: var(--meowv-os-focus);
}
article :deep(code) {
  font-size: 0.91em;
  font-family: var(--font-mono);
}
article :deep(:not(pre) > code) {
  background: var(--meowv-os-input-bg);
  padding: 1px 4px;
  border-radius: 4px;
}
article :deep(blockquote) {
  padding-inline-start: 12px;
  border-inline-start: 2px solid var(--meowv-os-divider);
  color: var(--text-muted);
}
article :deep(table) {
  font-size: 0.94em;
  overflow-wrap: normal;
}
article :deep(:is(td, th)) {
  border: 1px solid var(--meowv-os-divider);
  padding: 6px 9px;
  text-align: start;
}
article :deep(th) {
  background: var(--meowv-os-input-bg);
  color: var(--text);
  font-weight: 600;
}
article :deep(:is(.hljs-keyword, .hljs-title)) {
  color: light-dark(#8242c7, #d4a6ff);
}
article :deep(.hljs-string) {
  color: var(--meowv-os-accent);
}
@media (forced-colors: active) {
  article:focus-visible {
    forced-color-adjust: none;
    background: Canvas;
    color: CanvasText;
    box-shadow: inset 0 3px Highlight;
  }
  article:focus-visible :deep(.preview-content) {
    forced-color-adjust: auto;
  }
  article :deep(:is(pre, .preview-table):focus-visible) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
  article :deep(:is(pre, .preview-table):focus-visible > *) {
    forced-color-adjust: auto;
  }
}
</style>

<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref, watch } from 'vue';
import {
  parseMarkdownDocument,
  extractRelativeImagePaths,
  resolveRelativeAssetPath,
} from './services/markdown';
import type { WorkspaceFileNode } from './types/workspace';
const props = defineProps<{ text: string; path?: string; assets?: WorkspaceFileNode[] }>();
const emit = defineEmits<{ link: [target: string] }>();
const html = ref('');
const article = ref<HTMLElement>();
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
    tabindex="0"
    :aria-label="defaultT('markdown.mode.preview')"
    @click="follow"
    v-html="html"
  ></article>
</template>
<style scoped>
article {
  padding: 20px 26px;
  white-space: normal;
  font-size: 15px;
  line-height: 1.8;
  overflow-wrap: anywhere;
  overflow: auto;
  background: var(--surface);
  user-select: text;
}
article :deep(:is(h1, h2, h3, h4)) {
  margin: 1em 0 0.55em;
  font-weight: 700;
  line-height: 1.4;
}
article :deep(h1) {
  font-size: 1.85em;
}
article :deep(h2) {
  font-size: 1.48em;
}
article :deep(h3) {
  font-size: 1.22em;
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
  border-radius: 8px;
  overflow: hidden;
}
article :deep(p) {
  margin: 0.8em 0;
}
article :deep(a) {
  color: var(--meowv-os-accent);
  text-decoration: underline;
}
article :deep(ul) {
  list-style: disc;
  padding-left: 22px;
}
article :deep(ol) {
  list-style: decimal;
  padding-left: 22px;
}
article :deep(pre) {
  overflow: auto;
  padding: 14px;
  border-radius: 10px;
  background: var(--meowv-os-input-bg);
}
article :deep(code) {
  font-size: 0.91em;
  font-family: ui-monospace, monospace;
}
article :deep(blockquote) {
  padding-left: 15px;
  border-left: 3px solid var(--meowv-os-accent);
  color: var(--text-muted);
}
article :deep(:is(td, th)) {
  border: 1px solid var(--border);
  padding: 5px 10px;
}
article :deep(:is(.hljs-keyword, .hljs-title)) {
  color: light-dark(#8242c7, #d4a6ff);
}
article :deep(.hljs-string) {
  color: var(--meowv-os-accent);
}
</style>

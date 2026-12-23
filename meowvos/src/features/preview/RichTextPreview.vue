<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { defaultT as t } from '@/i18n';
const props = defineProps<{ text: string; format: string }>();
const html = ref('');
const failed = ref(false);
onMounted(async () => {
  const { text, format } = props;
  try {
    if (format === 'mermaid') {
      const { renderDiagram } = await import('@/core/mermaid/render');
      html.value = await renderDiagram(text);
    } else if (format === 'markdown') {
      const { default: MarkdownIt } = await import('markdown-it');
      // 只使用内置排版，原始 HTML、链接和图片都不生成可导航或联网的元素。
      const md = new MarkdownIt({ html: false, linkify: false }).disable([
        'link',
        'image',
        'autolink',
      ]);
      html.value = md.render(text);
    } else {
      const { default: hljs } = await import('highlight.js/lib/common');
      html.value = hljs.highlight(text, { language: format }).value;
    }
  } catch {
    failed.value = true;
  }
});
</script>
<template>
  <div class="rich" tabindex="0">
    <template v-if="failed"
      ><p role="status">{{ t('preview.fallback') }}</p>
      <pre>{{ text }}</pre>
    </template>
    <p v-else-if="!html" role="status">{{ t('preview.loading') }}</p>
    <article v-else-if="format === 'markdown'" v-html="html"></article>
    <div v-else-if="format === 'mermaid'" class="diagram" v-html="html"></div>
    <pre v-else v-html="html"></pre>
  </div>
</template>
<style scoped>
.rich {
  line-height: 1.75;
  user-select: text;
  overflow-wrap: anywhere;
  padding: clamp(12px, 3cqi, 32px);
}
article {
  max-width: 76ch;
  margin: auto;
}
article :deep(h1) {
  font-size: 1.75em;
}
article :deep(h2) {
  font-size: 1.4em;
}
article :deep(h3) {
  font-size: 1.18em;
}
article :deep(:is(h1, h2, h3, h4, h5, h6)) {
  font-weight: 650;
  margin: 1em 0 0.5em;
}
article :deep(> :first-child) {
  margin-top: 0;
}
article :deep(:is(ul, ol)) {
  padding-inline-start: 1.6em;
  list-style: revert;
}
article :deep(:is(p, blockquote, pre, table, ul, ol)) {
  margin-block: 0.8em;
}
article :deep(h1),
article :deep(h2) {
  border-bottom: 1px solid var(--meowv-os-divider);
  padding-bottom: 0.35em;
  line-height: 1.35;
}
article :deep(blockquote) {
  border-inline-start: 3px solid var(--meowv-os-accent);
  margin-inline: 0;
  padding-inline: 1em;
  color: var(--text-muted);
}
article :deep(pre),
article :deep(code) {
  background: var(--meowv-os-tile);
  border-radius: var(--radius-control);
  padding: 0.2em 0.35em;
}
article :deep(pre) {
  padding: 1em;
  overflow: auto;
}
article :deep(th),
article :deep(td) {
  border: 1px solid var(--meowv-os-divider);
  padding: 0.25em 0.75em;
}
.diagram {
  background: white;
  text-align: center;
  padding: 16px;
  border-radius: var(--radius-control);
}
.rich :deep(.hljs-keyword),
.rich :deep(.hljs-literal) {
  color: light-dark(#8f3089, #e5a8fa);
}
.rich :deep(.hljs-string),
.rich :deep(.hljs-number) {
  color: light-dark(#136d47, #82d5af);
}
.rich :deep(.hljs-title),
.rich :deep(.hljs-attr) {
  color: var(--meowv-os-accent);
}
.rich :deep(.hljs-comment) {
  color: var(--text-muted);
}
</style>

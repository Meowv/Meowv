<script setup lang="ts">
import { onMounted, onBeforeUnmount, nextTick, ref } from 'vue';
import { defaultT as t } from '@/i18n';
const props = defineProps<{ text: string; format: string }>();
const root = ref<HTMLElement>();
const headings = ref<string[]>([]);
const zoom = ref(100);
let closed = false;
onBeforeUnmount(() => {
  closed = true;
});
function go(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (select.value)
    root.value
      ?.querySelectorAll('article :is(h1,h2,h3,h4,h5,h6)')
      [Number(select.value)]?.scrollIntoView({ block: 'center' });
  select.value = '';
}
async function enhanceMarkdown() {
  const article = root.value?.querySelector('article');
  if (!article) return;
  headings.value = Array.from(
    article.querySelectorAll('h1,h2,h3,h4,h5,h6'),
    (el) => el.textContent?.trim() || '',
  );
  const blocks = Array.from(article.querySelectorAll('pre > code')).slice(0, 64);
  let diagrams = 0;
  for (const block of blocks) {
    if (closed) return;
    const language = block.className.match(/^language-([\w+-]+)$/)?.[1];
    const code = block.textContent ?? '';
    if (!language || code.length > 16384) continue;
    try {
      if (language === 'mermaid' && ++diagrams <= 6) {
        const { renderDiagram } = await import('@/core/mermaid/render');
        if (closed) return;
        const svg = await renderDiagram(code);
        if (closed) return;
        const figure = document.createElement('figure');
        figure.className = 'diagram';
        figure.innerHTML = svg;
        block.parentElement?.replaceWith(figure);
      } else {
        const { default: hljs } = await import('highlight.js/lib/common');
        if (!closed && hljs.getLanguage(language))
          block.innerHTML = hljs.highlight(code, { language }).value;
      }
    } catch {
      /* 渲染失败保留原始代码块。 */
    }
  }
}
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
      await nextTick();
      await enhanceMarkdown();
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
  <div ref="root" class="rich" tabindex="0">
    <select v-if="headings.length" class="outline" :aria-label="t('preview.outline')" @change="go">
      <option value="">{{ t('preview.outline') }}</option>
      <option v-for="(title, index) in headings" :key="index" :value="index">{{ title }}</option>
    </select>
    <template v-if="failed"
      ><p role="status">{{ t('preview.fallback') }}</p>
      <pre>{{ text }}</pre>
    </template>
    <p v-else-if="!html" role="status">{{ t('preview.loading') }}</p>
    <article v-else-if="format === 'markdown'" v-html="html"></article>
    <template v-else-if="format === 'mermaid'">
      <select v-model="zoom" :aria-label="t('preview.zoom')">
        <option v-for="n in [50, 75, 100, 150, 200, 300, 400]" :key="n" :value="n">{{ n }}%</option>
      </select>
      <div class="diagram" :style="{ width: zoom + '%' }" v-html="html"></div
    ></template>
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
article :deep(pre code) {
  background: transparent;
  padding: 0;
}
article :deep(th),
article :deep(td) {
  border: 1px solid var(--meowv-os-divider);
  padding: 0.25em 0.75em;
}
.rich select {
  max-width: 100%;
  padding: 6px 10px;
  margin-bottom: 10px;
  border-radius: 8px;
  background: var(--meowv-os-hover);
}
.rich :deep(.diagram svg) {
  width: 100%;
  height: auto;
  max-width: none !important;
}
.rich :deep(.diagram) {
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

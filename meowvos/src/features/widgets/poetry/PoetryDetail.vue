<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import type { WidgetDetailProps } from '../contract';
import { createPoetryDetailState, type PoetryDetailState } from './poetryDetailState';
import { usePoetry } from './usePoetry';
import InkLandscape from './InkLandscape.vue';
const props = defineProps<WidgetDetailProps & { detailState?: PoetryDetailState }>();
const { poem, state } = usePoetry(props);
const reader = props.detailState ?? createPoetryDetailState();
const origin = computed(() => poem.value.origin);
const verses = computed(() => origin.value.content.join('\n'));
const quote = computed(() => poem.value.content);
const highlight = computed(() => {
  const text = verses.value;
  const index = text.indexOf(quote.value);
  if (index >= 0)
    return {
      before: text.slice(0, index),
      match: quote.value,
      after: text.slice(index + quote.value.length),
    };
  // 推荐句偶尔跨越原文的两行，保留原诗的换行。
  const compact = quote.value.replace(/\s/g, '');
  const first = text.replace(/\s/g, '').indexOf(compact);
  if (first < 0) return { before: '', match: quote.value, after: '\n\n' + text };
  const offsets = Array.from(text.matchAll(/\S/g), (m) => m.index);
  const start = offsets[first]!;
  const end = offsets[first + compact.length - 1]! + 1;
  return { before: text.slice(0, start), match: text.slice(start, end), after: text.slice(end) };
});
const page = ref<HTMLElement>();
watch(poem, () => {
  reader.translated = false;
  page.value?.scrollTo?.(0, 0);
});
</script>

<template>
  <section class="reader" data-poetry-detail>
    <InkLandscape class="art" :tags="poem.matchTags" :verse="quote" />
    <div ref="page" v-reveal-scrollbar class="page desktop-app-scroll">
      <article :key="poem.id">
        <h2>{{ origin.title }}</h2>
        <p>{{ origin.dynasty }} · {{ origin.author }}</p>
        <div class="full">
          {{ highlight.before }}<mark>{{ highlight.match }}</mark
          >{{ highlight.after }}
        </div>
        <p v-if="reader.translated && origin.translate?.length" class="translation">
          {{ origin.translate.join('\n') }}
        </p>
        <p v-if="!state || state.storageError" role="status">{{ t('widget.poetry.storage') }}</p>
        <p v-else-if="state.failed" role="status">{{ t('widget.poetry.offline') }}</p>
      </article>
    </div>
    <p class="source">
      {{ t('widget.poetry.source') }} ·
      <a href="https://www.jinrishici.com/" target="_blank" rel="noopener noreferrer">{{
        t('widget.poetry.sourceSite')
      }}</a>
    </p>
  </section>
</template>

<style scoped>
.reader {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  container-type: inline-size;
  text-align: center;
  color: var(--text);
  font-size: var(--text-body-size);
}
.art {
  position: absolute;
  z-index: -1;
  right: 0;
  bottom: 0;
  height: min(42%, 200px);
  width: min(56%, 340px);
  opacity: 0.32;
  pointer-events: none;
}
.source {
  position: absolute;
  left: 16px;
  bottom: 10px;
  font: 400 var(--text-micro-size)/1.4 var(--font-ui);
  color: var(--text-muted);
}
.source a {
  color: inherit;
  text-decoration: none;
}
.source a:hover {
  color: var(--text);
}
@container (max-width: 480px) {
  .source {
    display: none;
  }
}
.page {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  padding: 16px 28px 44px;
  overflow-wrap: anywhere;
  user-select: text;
  overscroll-behavior: contain;
}
.page > article {
  width: 100%;
  margin-block: auto;
}
h2,
.full {
  font-family: var(--font-reading);
}
h2 {
  margin: 4px 0 8px;
  font-size: var(--text-large-title-size);
  font-weight: 600;
  line-height: 1.35;
}
p {
  font: 400 var(--text-caption-size)/1.8 var(--font-ui);
  color: var(--text-secondary);
}
.full {
  white-space: pre-line;
  font-size: var(--text-title-size);
  line-height: 2;
  margin: 22px auto 24px;
  text-wrap: pretty;
}
mark {
  background: var(--meowv-os-selected);
  color: inherit;
  border-radius: 4px;
}
.translation {
  padding: 14px 16px;
  text-align: left;
  background: var(--meowv-os-control);
  font-size: var(--text-body-size);
  line-height: 1.9;
  white-space: pre-line;
  border-radius: var(--radius-control);
}
a {
  text-decoration: underline;
}
</style>

<style>
/* 底色由详情窗口外框承载，标题栏与内容共用同一表面。 */
[data-window-frame]:has([data-poetry-detail]) {
  background:
    linear-gradient(155deg, light-dark(#fff9eb88, #19292777), transparent), var(--glass-reflection),
    var(--meowv-os-glass-surface, var(--glass-bg));
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  [data-window-frame]:has([data-poetry-detail]) {
    background: var(--surface);
  }
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  [data-window-frame]:has([data-poetry-detail]) {
    background: var(--surface);
  }
}
</style>

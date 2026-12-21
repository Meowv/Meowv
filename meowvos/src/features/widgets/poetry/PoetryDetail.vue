<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { UiIcon } from '@/shared/icons';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import type { WidgetDetailProps } from '../contract';
import { copyPoem, usePoetry } from './usePoetry';
import InkLandscape from './InkLandscape.vue';
const props = defineProps<WidgetDetailProps>();
const { poem, state, toggle, refresh, saved } = usePoetry(props);
const shelf = ref(false);
const selected = ref<string>();
const translated = ref(false);
const current = computed(
  () => state.value?.favorites.find((item) => item.id === selected.value) ?? poem.value,
);
const origin = computed(() => current.value.origin);
const verses = computed(() => origin.value.content.join('\n'));
const quote = computed(() => current.value.content);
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
watch(current, () => {
  translated.value = false;
  page.value?.scrollTo?.(0, 0);
});
function show(id?: string) {
  selected.value = id;
  shelf.value = false;
  page.value?.scrollTo?.(0, 0);
}
</script>

<template>
  <section class="reader">
    <header>
      <button type="button" @click="shelf || selected ? show() : (shelf = true)">
        <UiIcon :name="shelf || selected ? 'chevron-left' : 'star'" :size="16" />{{
          t(shelf || selected ? 'widget.poetry.back' : 'widget.poetry.saved')
        }}
      </button>
      <button
        v-if="!shelf"
        type="button"
        :disabled="!state || state.loading || state.storageError"
        @click="
          show();
          refresh(true);
        "
      >
        <UiIcon name="refresh" :size="16" />{{
          t(state?.loading ? 'widget.poetry.loading' : 'widget.poetry.next')
        }}
      </button>
    </header>
    <div ref="page" v-reveal-scrollbar class="page desktop-app-scroll">
      <template v-if="shelf">
        <p v-if="!state?.favorites.length">{{ t('widget.poetry.empty') }}</p>
        <button
          v-for="entry in state?.favorites"
          :key="entry.id"
          class="favorite"
          type="button"
          @click="show(entry.id)"
        >
          {{ entry.content }}<small>{{ entry.origin.author }}《{{ entry.origin.title }}》</small>
        </button>
      </template>
      <article v-else :key="current.id">
        <h2>{{ origin.title }}</h2>
        <p>{{ origin.dynasty }} · {{ origin.author }}</p>
        <div class="full">
          {{ highlight.before }}<mark>{{ highlight.match }}</mark
          >{{ highlight.after }}
        </div>
        <p v-if="translated && origin.translate?.length" class="translation">
          {{ origin.translate.join('\n') }}
        </p>
        <p v-if="!state || state.storageError" role="status">{{ t('widget.poetry.storage') }}</p>
        <p v-else-if="state.failed" role="status">{{ t('widget.poetry.offline') }}</p>
        <details>
          <summary>{{ t('widget.poetry.source') }}</summary>
          {{ t('widget.poetry.privacy') }}
          <a href="https://www.jinrishici.com/" target="_blank" rel="noopener noreferrer"
            >jinrishici.com</a
          >
        </details>
      </article>
    </div>
    <footer v-if="!shelf">
      <InkLandscape class="art" :tags="current.matchTags" :verse="quote" />
      <button
        v-if="origin.translate?.length"
        type="button"
        :aria-pressed="translated"
        @click="translated = !translated"
      >
        {{ t('widget.poetry.translate') }}
      </button>
      <button
        type="button"
        :disabled="!state || state.saving || state.storageError"
        :aria-pressed="saved(current)"
        @click="toggle(current)"
      >
        <UiIcon :name="saved(current) ? 'star-filled' : 'star'" :size="16" />{{
          t(saved(current) ? 'widget.poetry.unsave' : 'widget.poetry.save')
        }}
      </button>
      <button type="button" @click="copyPoem(current, t)">
        <UiIcon name="copy" :size="16" />{{ t('widget.poetry.copy') }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.reader {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  text-align: center;
  color: var(--text);
  background: linear-gradient(155deg, light-dark(#fff9eb88, #19292777), transparent);
  font-size: var(--text-body-size);
}
header,
footer {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
}
footer {
  position: relative;
  isolation: isolate;
  justify-content: center;
  border-top: 1px solid var(--meowv-os-divider);
}
.art {
  position: absolute;
  z-index: -1;
  right: 0;
  bottom: 0;
  height: 100%;
  width: 56%;
  opacity: 0.35;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 36px;
  border-radius: var(--radius-control);
  padding: 5px 10px;
  font-weight: 500;
  font-size: var(--text-control-size);
}
button:is(:hover, :focus-visible),
summary:focus-visible,
button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
.page {
  flex: 1;
  min-height: 0;
  padding: 12px 24px;
  overflow-wrap: anywhere;
  user-select: text;
  overscroll-behavior: contain;
}
h2,
.favorite,
.full {
  font-family: var(--font-reading);
}
h2 {
  font-size: var(--text-large-title-size);
  font-weight: 600;
}
p,
details,
small {
  font: 400 var(--text-caption-size)/1.8 var(--font-ui);
  color: var(--text-secondary);
}
.full {
  white-space: pre-line;
  font-size: var(--text-title-size);
  line-height: 2.1;
  margin: 24px auto;
  text-wrap: pretty;
}
mark {
  background: var(--meowv-os-selected);
  color: inherit;
  border-radius: 4px;
}
.translation {
  padding: 14px;
  text-align: left;
  background: var(--meowv-os-control);
  font-size: var(--text-body-size);
  white-space: pre-line;
  border-radius: var(--radius-control);
}
details {
  margin-top: 24px;
}
summary {
  cursor: pointer;
}
a {
  text-decoration: underline;
}
.favorite {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 16px 0;
  font-size: var(--text-headline-size);
  border-bottom: 1px solid var(--meowv-os-divider);
}
</style>

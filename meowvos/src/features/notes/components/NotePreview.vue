<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { NoteAttachment } from '@/domain/note';
import { defaultT } from '@/i18n';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import NoteImageDialog from './NoteImageDialog.vue';

const props = defineProps<{
  content: string;
  compact?: boolean;
  attachments?: readonly NoteAttachment[];
  removeImages?: boolean;
}>();
const emit = defineEmits<{ removeImage: [id: string, image: HTMLElement | null] }>();
const root = ref<HTMLElement>();
const renderer = ref<typeof import('../services/markdown').renderNoteMarkdown>();
const html = computed(() => renderer.value?.(props.content, !!props.compact));
const urls = new Map<string, { blob: Blob; url: string }>();
const opened = ref<string>();

watch(
  () => props.content,
  (value) => {
    if (value.trim() && !renderer.value)
      void import('../services/markdown').then((module) => {
        renderer.value = module.renderNoteMarkdown;
      });
  },
  { immediate: true },
);

function release(id: string) {
  const image = urls.get(id);
  if (!image) return;
  URL.revokeObjectURL(image.url);
  urls.delete(id);
  if (opened.value === image.url) opened.value = undefined;
}

watch(
  [html, () => props.attachments, () => props.removeImages],
  async (_, __, clean) => {
    let cancelled = false;
    clean(() => {
      cancelled = true;
    });
    await nextTick();
    if (cancelled || !root.value) return;
    const available = new Map(props.attachments?.map((item) => [item.id, item.blob]));
    const visible = new Set<string>();
    for (const node of root.value.querySelectorAll<HTMLElement>('[data-note-image]')) {
      const id = node.dataset.noteImage!;
      const blob = available.get(id);
      if (!blob) {
        node.replaceChildren();
        continue;
      }
      visible.add(id);
      if (urls.get(id)?.blob !== blob) {
        release(id);
        urls.set(id, { blob, url: URL.createObjectURL(blob) });
      }
      const image = document.createElement('img');
      image.loading = 'lazy';
      image.alt = '';
      image.src = urls.get(id)!.url;
      if (props.compact) {
        node.replaceChildren(image);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'meowv-os-control-glow';
      button.dataset.previewImage = id;
      button.setAttribute('aria-label', defaultT('notes.imageOpen'));
      button.append(image);
      node.replaceChildren(button);
      if (props.removeImages) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'meowv-os-control-glow';
        remove.textContent = defaultT('notes.imageRemove');
        remove.dataset.removeImage = id;
        node.append(remove);
      }
    }
    for (const id of urls.keys()) if (!visible.has(id)) release(id);
  },
  { immediate: true, flush: 'post' },
);

function handleClick(event: MouseEvent) {
  const target = event.target instanceof Element ? event.target : null;
  const link = target?.closest('a');
  if (link) {
    event.preventDefault();
    event.stopPropagation();
    const url = link.getAttribute('href');
    if (!props.compact && isAllowedLinkUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
  }
  const remove = target?.closest<HTMLElement>('[data-remove-image]')?.dataset.removeImage;
  if (remove) {
    event.stopPropagation();
    emit('removeImage', remove, target?.closest('[data-note-image]')?.querySelector('img') ?? null);
    return;
  }
  const id = target?.closest<HTMLElement>('[data-preview-image]')?.dataset.previewImage;
  const image = id && urls.get(id);
  if (!image) return;
  event.stopPropagation();
  opened.value = image.url;
}

onBeforeUnmount(() => {
  for (const id of urls.keys()) release(id);
});
</script>

<template>
  <div
    ref="root"
    class="note-markdown"
    :class="{ 'note-markdown-compact': compact }"
    @click="handleClick"
  >
    <div v-if="html !== undefined" v-html="html"></div>
    <div v-else class="note-preview-fallback">{{ content }}</div>
  </div>
  <NoteImageDialog v-if="opened" :src="opened" @close="opened = undefined" />
</template>

<style scoped>
.note-markdown {
  font-family: var(--font-system);
  overflow-wrap: anywhere;
  min-inline-size: 0;
}
.note-preview-fallback {
  white-space: pre-wrap;
}
.note-markdown :deep(p) {
  margin: 0 0 0.7em;
}
.note-markdown :deep(p:last-child) {
  margin-bottom: 0;
}
.note-markdown :deep(h1),
.note-markdown :deep(h2),
.note-markdown :deep(h3) {
  font-size: 1.15em;
  font-weight: 750;
  margin: 0.4em 0;
}
.note-markdown :deep(ul) {
  list-style: disc;
  padding-inline-start: 1.3em;
}
.note-markdown :deep(ol) {
  list-style: decimal;
  padding-inline-start: 1.3em;
}
.note-markdown :deep(blockquote) {
  border-inline-start: 2px solid var(--note-divider);
  padding-inline-start: 0.7em;
}
.note-markdown :deep(a) {
  color: var(--note-accent);
  text-decoration: underline;
}
.note-markdown :deep(input) {
  accent-color: var(--note-accent);
  vertical-align: baseline;
}
.note-markdown :deep(li:has(> input:first-child)) {
  list-style: none;
}
.note-markdown :deep(pre) {
  white-space: pre-wrap;
  padding: 0.45em;
  border-radius: 0.4em;
  background: var(--note-header);
}
.note-markdown :deep([data-note-image] img) {
  max-width: 100%;
  max-height: 15rem;
  border-radius: 6px;
}
.note-markdown :deep([data-remove-image]) {
  display: block;
  font-size: 0.8em;
  color: var(--note-accent);
}
.note-markdown-compact {
  pointer-events: none;
}
.note-markdown-compact :deep(a) {
  visibility: inherit;
}
.note-markdown-compact :deep(pre) {
  max-height: 4em;
  overflow: hidden;
}
.note-markdown-compact :deep([data-note-image] img) {
  max-height: 6em;
}
</style>

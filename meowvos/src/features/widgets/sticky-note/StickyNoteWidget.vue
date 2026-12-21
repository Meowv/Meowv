<script setup lang="ts">
import { computed, watch } from 'vue';
import { noteSummary, type Note } from '@/domain/note';
import { readStickyNoteConfig } from '@/domain/widget';
import { NotePreview, paperStyle, useNotesStore } from '@/features/notes';
import type { WidgetCardProps } from '../contract';

const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{
  'open-detail': [];
  'note-action': [action: 'change'];
}>();
const notes = props.preview ? undefined : useNotesStore();
const sample: Note = {
  id: 'preview',
  color: 'yellow',
  createdAt: 0,
  updatedAt: 0,
  lastEditedAt: 0,
  revision: 1,
  content: '周末计划\n\n- [x] 预约展览\n- [ ] 买一束花\n- [ ] 带上相机',
};

const config = computed(() => readStickyNoteConfig(props.item.widgetConfig, props.size));
const note = computed(() =>
  props.preview
    ? sample
    : config.value?.mode === 'single'
      ? notes?.find(config.value.noteId)
      : undefined,
);
const summary = computed(() => noteSummary(note.value?.content ?? ''));
const attachments = computed(() =>
  note.value && !props.preview ? notes?.attachmentsFor(note.value.id) : undefined,
);
function opacityOf(id?: string) {
  return id ? (notes?.canvas.get(id)?.opacity ?? 1) : 1;
}
const paper = computed(() => paperStyle(note.value?.color ?? 'yellow', opacityOf(note.value?.id)));
const compact = computed(() => props.size === 'small');
const updated = computed(() =>
  note.value && !props.preview
    ? new Intl.DateTimeFormat(props.language, {
        month: 'short',
        day: 'numeric',
        timeZone: props.timeZone,
      }).format(note.value.lastEditedAt)
    : '',
);
const missing = computed(() =>
  note.value?.deletedAt
    ? props.t('notes.deleted')
    : props.t(
        notes?.failed ? 'notes.loadFailed' : notes?.ready ? 'notes.missing' : 'widget.cardLoading',
      ),
);

// The gallery renders a sample even while the account is hydrating; it never opens the database.
watch(
  () => [props.preview, props.item.id] as const,
  ([preview]) => {
    if (!preview) void notes?.init();
  },
  { immediate: true },
);
</script>

<template>
  <div :style="paper" class="note-single-widget" :data-note-size="size">
    <button
      v-if="!note || note.deletedAt"
      type="button"
      class="note-widget-message meowv-os-control-glow"
      @click.stop="emit('note-action', 'change')"
    >
      {{ missing }}
    </button>
    <button
      v-else
      type="button"
      class="note-widget-content meowv-os-control-glow"
      :aria-label="summary.title || t('notes.open')"
      @click.stop="emit('open-detail')"
    >
      <span v-if="summary.title" class="note-widget-title">{{ summary.title }}</span>
      <span v-else-if="!note.content.trim()" class="note-widget-message">{{
        t('notes.placeholder')
      }}</span>
      <NotePreview v-if="summary.body" :content="summary.body" :attachments="attachments" compact />
      <time
        v-if="!compact && updated && note.content.trim()"
        class="note-widget-time"
        :datetime="new Date(note.lastEditedAt).toISOString()"
        :aria-label="t('notes.updated', { time: updated })"
        >{{ updated }}</time
      >
    </button>
  </div>
</template>

<style scoped>
.note-single-widget {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  color: var(--note-foreground);
  container-type: size;
  background:
    var(--glass-reflection),
    color-mix(in srgb, var(--note-background) var(--note-glass-alpha, 80%), transparent);
  -webkit-backdrop-filter: blur(14px) saturate(var(--glass-saturation));
  backdrop-filter: blur(14px) saturate(var(--glass-saturation));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--note-foreground) 12%, transparent);
}
.note-widget-content {
  display: flex;
  flex-direction: column;
  gap: 0.32em;
  text-align: start;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: clamp(9px, 8cqh, 18px);
  border: 0;
  background-color: transparent;
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1.46;
}
.note-widget-title {
  font-weight: var(--font-weight-semibold);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
  max-width: 100%;
  flex: none;
}
.note-widget-content :deep(.note-markdown) {
  overflow: hidden;
  width: 100%;
}
.note-widget-time {
  margin-top: auto;
  align-self: end;
  flex: none;
  color: var(--note-muted);
  font-size: var(--text-micro-size);
}
.note-widget-message {
  color: var(--note-muted);
  text-align: start;
  font-size: var(--text-caption-size);
  overflow-wrap: anywhere;
  padding: 8px;
}
.note-widget-content .note-widget-message {
  padding: 0;
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .note-single-widget {
    background: color-mix(in srgb, var(--note-background) 92%, var(--meowv-os-raised));
  }
}
</style>

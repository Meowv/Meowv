<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, watch } from 'vue';
import { noteSummary, type Note, type NoteColor } from '@/domain/note';
import { readStickyNoteConfig } from '@/domain/widget';
import { NoteColorPicker, NotePreview, paperStyle, useNotesStore } from '@/features/notes';
import { showToast } from '@/shared/composables/useToast';
import { UiIcon } from '@/shared/icons';
import type { WidgetCardProps } from '../contract';
import { hiddenNoteWidgets } from './hidden';

const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{
  'open-detail': [];
  'note-action': [action: 'change'];
}>();
const notes = props.preview ? undefined : useNotesStore();
const previewEditedAt = Date.now();
const sample: Note = {
  id: 'preview',
  color: 'yellow',
  createdAt: 0,
  updatedAt: 0,
  lastEditedAt: previewEditedAt,
  revision: 1,
  get content() {
    return defaultT('widget.stickyNote.sampleText');
  },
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
const hidden = computed(() => !props.preview && hiddenNoteWidgets.has(props.item.id));
const showControls = computed(() => !props.preview && !!note.value && !note.value.deletedAt);
const color = computed<NoteColor>(() => note.value?.color ?? 'yellow');
function toggleHidden() {
  if (hidden.value) hiddenNoteWidgets.delete(props.item.id);
  else hiddenNoteWidgets.add(props.item.id);
}
function setColor(next: NoteColor) {
  const current = note.value;
  if (!current || props.preview) return;
  void notes?.updateColor(current.id, next).catch(() => {
    showToast(props.t('notes.saveFailed'), { kind: 'error' });
  });
}
const updated = computed(() =>
  note.value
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
    <div v-if="showControls" class="note-widget-actions">
      <div class="note-widget-color" data-note-widget-color>
        <NoteColorPicker :t="t" :color="color" @select="setColor" />
      </div>
      <button
        type="button"
        class="note-widget-visibility"
        :aria-label="hidden ? t('notes.showContent') : t('notes.hideContent')"
        :title="hidden ? t('notes.showContent') : t('notes.hideContent')"
        :aria-pressed="hidden"
        data-note-widget-visibility
        @pointerdown.stop
        @click.stop="toggleHidden"
      >
        <UiIcon :name="hidden ? 'show' : 'hide'" :size="14" />
      </button>
    </div>
    <button
      v-if="!note || note.deletedAt"
      type="button"
      class="note-widget-message meowv-os-control-glow"
      @click.stop="emit('note-action', 'change')"
    >
      {{ missing }}
    </button>
    <div
      v-else-if="hidden"
      class="note-widget-hidden"
      role="status"
      data-note-widget-hidden
      @click.stop
    >
      <UiIcon name="hide" :size="18" aria-hidden="true" />
      <span>{{ t('notes.contentHidden') }}</span>
    </div>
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
  position: relative;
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
.note-widget-actions {
  position: absolute;
  z-index: 1;
  top: clamp(4px, 4cqh, 8px);
  right: clamp(4px, 4cqh, 8px);
  display: flex;
  align-items: center;
  gap: 2px;
  transition: opacity 120ms ease;
}
@media (hover: hover) and (pointer: fine) {
  .note-single-widget:not(:hover, :focus-within) .note-widget-actions {
    opacity: 0;
    pointer-events: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .note-widget-actions {
    transition: none;
  }
}
.note-widget-color {
  display: flex;
}
.note-widget-visibility {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  color: var(--note-muted);
  opacity: 0.72;
  transition:
    color 120ms ease,
    background-color 120ms ease,
    opacity 120ms ease;
}
.note-widget-visibility:is(:hover, :focus-visible) {
  opacity: 1;
  color: var(--note-foreground);
  background-color: color-mix(in srgb, var(--note-foreground) 12%, transparent);
}
.note-widget-actions :deep(.note-icon-button) {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  opacity: 0.72;
  transition:
    background-color 120ms ease,
    opacity 120ms ease;
}
.note-widget-actions :deep(.note-icon-button:is(:hover, :focus-visible)) {
  opacity: 1;
  background-color: color-mix(in srgb, var(--note-foreground) 12%, transparent);
}
.note-widget-actions :deep(.note-color-swatch) {
  width: 14px;
  height: 14px;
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
  padding-inline-end: calc(clamp(9px, 8cqh, 18px) + 44px);
  border: 0;
  background-color: transparent;
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1.46;
}
.note-widget-hidden {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4em;
  padding: clamp(9px, 8cqh, 18px);
  color: var(--note-muted);
  font-size: var(--text-caption-size);
  text-align: center;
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

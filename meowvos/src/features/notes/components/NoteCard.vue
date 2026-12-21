<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { noteSummary, type Note, type NoteCanvasState } from '@/domain/note';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { paperStyle } from '../runtime/colors';
import NoteColorPicker from './NoteColorPicker.vue';
import NoteBody from './NoteBody.vue';
import NoteMenuButton from './NoteMenuButton.vue';
import NoteOpacityPicker from './NoteOpacityPicker.vue';

const props = defineProps<{
  note: Note;
  state: NoteCanvasState;
  editing: boolean;
  t: Translate;
}>();
const emit = defineEmits<{
  edit: [];
  preview: [];
  open: [];
  add: [];
  delete: [source: HTMLElement | null];
  color: [color: Note['color']];
  change: [state: NoteCanvasState];
}>();
const title = computed(() => noteSummary(props.note.content).title || props.t('notes.emptyTitle'));
const collapsed = computed(() => props.state.collapsed);
const more = computed<MenuEntry[]>(() => [
  { id: 'open', label: props.t('notes.openWindow'), icon: 'open-external' },
  { id: 'add', label: props.t('notes.addToDesktop'), icon: 'widget-add' },
  { id: 'delete', label: props.t('notes.delete'), danger: true, icon: 'delete', divider: true },
]);
const style = computed(() => paperStyle(props.note.color, props.state.opacity));
const card = useTemplateRef('card');
const header = useTemplateRef('header');
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(header);

function toggle() {
  if (props.editing) emit('preview');
  emit('change', { ...props.state, collapsed: !collapsed.value });
}
function action(id: string) {
  switch (id) {
    case 'open':
      emit('open');
      break;
    case 'add':
      emit('add');
      break;
    case 'delete':
      emit('delete', card.value);
      break;
  }
}
</script>

<template>
  <article
    ref="card"
    class="note-card note-paper"
    :style="style"
    :data-note-card="note.id"
    :class="{ 'note-card--editing': editing }"
  >
    <header
      ref="header"
      class="note-card-header"
      @pointerdown.capture="clearGlow"
      @pointermove="moveGlow"
      @pointerleave="clearGlow"
      @dblclick="!($event.target as Element).closest('button') && toggle()"
    >
      <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
      <button
        type="button"
        class="note-icon-button note-card-collapse meowv-os-control-glow"
        :aria-label="collapsed ? t('notes.expand') : t('notes.collapse')"
        :title="collapsed ? t('notes.expand') : t('notes.collapse')"
        @click.stop="toggle"
      >
        <UiIcon :name="collapsed ? 'chevron-down' : 'chevron-up'" :size="15" />
      </button>
      <span class="note-card-title" :title="title">{{ title }}</span>
      <div class="note-paper-actions">
        <NoteColorPicker :t="t" :color="note.color" @select="emit('color', $event)" />
        <NoteOpacityPicker
          :color="note.color"
          :opacity="state.opacity"
          :t="t"
          @change="emit('change', { ...state, opacity: $event })"
        />
        <NoteMenuButton :label="t('notes.more')" :entries="more" @select="action" />
      </div>
    </header>
    <NoteBody
      v-if="!collapsed"
      :note="note"
      :t="t"
      :editing="editing"
      hide-title
      @edit="emit('edit')"
      @preview="emit('preview')"
    />
  </article>
</template>

<style scoped>
.note-card {
  --note-shadow: 0 10px 28px rgb(8 13 25 / 18%);
  display: flex;
  flex-direction: column;
  min-inline-size: 0;
  border: 1px solid color-mix(in srgb, var(--note-foreground) 12%, transparent);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: var(--note-shadow);
  position: relative;
  isolation: isolate;
}
.note-card :deep(.note-paper-content) {
  max-height: 230px;
}
.note-card :deep(textarea) {
  min-height: 150px;
}
.note-card-header {
  position: relative;
  isolation: isolate;
  min-height: 34px;
  display: flex;
  gap: 3px;
  align-items: center;
  padding: 0 6px 0 4px;
  background: color-mix(in srgb, var(--note-foreground) 5%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--note-foreground) 10%, transparent);
}
.note-card-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-control-size);
  font-weight: var(--font-weight-semibold);
}
.note-card-collapse {
  width: 24px;
  height: 26px;
  color: var(--note-muted);
}
@media (hover: hover) and (pointer: fine) {
  .note-card:not(:hover, :focus-within) .note-paper-actions {
    opacity: 0;
  }
}
</style>

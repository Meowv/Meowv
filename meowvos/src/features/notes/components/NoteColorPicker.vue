<script setup lang="ts">
import { ref, useId } from 'vue';
import { NOTE_COLORS, type NoteColor } from '@/domain/note';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import PickerPopover from '@/shared/ui/PickerPopover.vue';
import { paperStyle } from '../runtime/colors';

const props = defineProps<{ color: NoteColor; t: Translate }>();
const emit = defineEmits<{ select: [color: NoteColor] }>();
const anchor = ref<HTMLButtonElement>();
const open = ref(false);
const active = ref(0);
const id = useId();

function toggle() {
  active.value = NOTE_COLORS.indexOf(props.color);
  open.value = !open.value;
}
function close(restore: boolean) {
  open.value = false;
  if (restore) anchor.value?.focus({ preventScroll: true });
}
function move(event: KeyboardEvent) {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[event.key];
  if (offset === undefined || event.isComposing) return;
  event.preventDefault();
  active.value = (active.value + offset + NOTE_COLORS.length) % NOTE_COLORS.length;
  const button = (event.currentTarget as HTMLElement).querySelectorAll('button')[active.value];
  button?.focus();
}
function select(color: NoteColor) {
  emit('select', color);
  close(true);
}
</script>

<template>
  <button
    ref="anchor"
    type="button"
    class="note-icon-button meowv-os-control-glow"
    :aria-label="`${t('notes.color')} · ${t('notes.colors.' + color)}`"
    :title="t('notes.color')"
    aria-haspopup="dialog"
    :aria-expanded="open"
    :aria-controls="open ? id : undefined"
    data-no-drag
    @pointerdown.stop
    @click.stop="toggle"
  >
    <span class="note-color-swatch" :style="paperStyle(color)" />
  </button>
  <PickerPopover
    v-if="anchor && open"
    :id="id"
    :open="open"
    :anchor="anchor"
    :label="t('notes.color')"
    focus-panel
    @close="close"
  >
    <div class="note-color-grid" role="radiogroup" :aria-label="t('notes.color')" @keydown="move">
      <button
        v-for="(swatch, index) in NOTE_COLORS"
        :key="swatch"
        type="button"
        class="meowv-os-control-glow"
        role="radio"
        :aria-label="t('notes.colors.' + swatch)"
        :title="t('notes.colors.' + swatch)"
        :tabindex="active === index ? 0 : -1"
        :aria-checked="swatch === color"
        :data-picker-focus="active === index ? '' : undefined"
        :style="paperStyle(swatch)"
        @click="select(swatch)"
      >
        <UiIcon v-if="swatch === color" name="confirm" :size="15" />
      </button>
    </div>
  </PickerPopover>
</template>

<style scoped>
.note-color-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
}
.note-color-grid button {
  display: grid;
  place-items: center;
  min-height: 28px;
  background-color: var(--note-background);
  color: var(--note-foreground);
  border-radius: 7px;
}
.note-color-grid button:hover {
  scale: 1.04;
}
</style>

<script setup lang="ts">
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { noteHeaderColor, showNoteColorPicker } from './stickyNoteUi';

defineProps<{ item: DesktopItem; t: Translate }>();
</script>

<template>
  <button
    type="button"
    class="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-black/10"
    :aria-label="t('widget.stickyNote.color')"
    :aria-expanded="showNoteColorPicker"
    data-note-color-toggle
    @click.stop="showNoteColorPicker = !showNoteColorPicker"
  >
    <span
      class="h-4 w-4 rounded-full border-2 border-white shadow-sm"
      :style="{ background: noteHeaderColor(item) }"
    />
  </button>
</template>

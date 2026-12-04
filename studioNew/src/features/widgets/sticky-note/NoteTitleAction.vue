<script setup lang="ts">
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { noteHeaderColor, type NoteWindowState } from './stickyNoteUi';

defineProps<{ item: DesktopItem; t: Translate; detailState: NoteWindowState }>();
</script>

<template>
  <button
    type="button"
    class="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-[var(--studio-selected)]"
    :aria-label="t('widget.stickyNote.color')"
    :aria-expanded="detailState.colorPickerOpen"
    data-note-color-toggle
    @click.stop="detailState.colorPickerOpen = !detailState.colorPickerOpen"
  >
    <span
      class="h-4 w-4 rounded-full border-2 border-transparent shadow-sm"
      :style="{ background: noteHeaderColor(item) }"
    />
  </button>
</template>

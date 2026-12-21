<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import { defaultT } from '@/i18n';
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow';
import { UiIcon } from '@/shared/icons';

defineProps<{ src: string }>();
const emit = defineEmits<{ close: [] }>();
const dialog = useTemplateRef('dialog');
const header = useTemplateRef('header');
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(header);

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="note-image-dialog meowv-os-modal-panel"
    :aria-label="defaultT('notes.imagePreview')"
    @cancel.prevent.stop="emit('close')"
    @keydown.esc.prevent.stop="emit('close')"
    @click.stop="emit('close')"
  >
    <header
      ref="header"
      class="note-image-header"
      @pointerdown.capture="clearGlow"
      @pointermove="moveGlow"
      @pointerleave="clearGlow"
    >
      <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
      <span>{{ defaultT('notes.imagePreview') }}</span>
      <button
        type="button"
        class="note-icon-button meowv-os-control-glow"
        :aria-label="defaultT('window.close')"
        :title="defaultT('window.close')"
        @click.stop="emit('close')"
      >
        <UiIcon name="close" :size="16" />
      </button>
    </header>
    <div class="note-image-content">
      <img :src="src" alt="" />
    </div>
  </dialog>
</template>

<style scoped>
.note-image-dialog {
  margin: auto;
  padding: 0;
  max-width: calc(100dvw - 2rem);
  max-height: calc(100dvh - 2rem);
  border: 0;
  border-radius: var(--radius-dialog);
  overflow: hidden;
}
.note-image-dialog::backdrop {
  background: var(--meowv-os-scrim);
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
}
.note-image-header {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 12px;
  background: var(--meowv-os-tile);
  font-size: var(--text-control-size);
  font-weight: 600;
}
.note-image-content {
  padding: 12px;
}
.note-image-dialog img {
  display: block;
  margin: 0 auto;
  max-height: min(85dvh, calc(100dvh - 7rem));
  max-width: min(88dvw, calc(100dvw - 3.5rem));
  object-fit: contain;
}
</style>

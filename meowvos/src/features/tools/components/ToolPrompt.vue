<script setup lang="ts">
import { defaultT } from '@/i18n';
import { onBeforeUnmount, onMounted, ref } from 'vue';
defineProps<{ message: string; options: string[] }>();
const emit = defineEmits<{ choose: [number] }>();
const dialog = ref<HTMLDialogElement>();
const trigger = document.activeElement;
onBeforeUnmount(() => {
  dialog.value?.close?.();
  if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
});
onMounted(() =>
  dialog.value?.showModal ? dialog.value.showModal() : dialog.value?.setAttribute('open', ''),
);
</script>
<template>
  <dialog
    ref="dialog"
    class="meowv-os-modal-panel"
    role="alertdialog"
    @keydown.esc.prevent.stop="emit('choose', -1)"
    aria-labelledby="tool-question"
    @cancel.prevent="emit('choose', -1)"
  >
    <strong id="tool-question">{{ message }}</strong>
    <div>
      <button autofocus @click="emit('choose', -1)">
        {{ options.length ? defaultT('common.cancel') : defaultT('common.close') }}</button><button
        v-for="(option, i) in options"
        :key="option"
        @click="emit('choose', i)"
      >
        {{ option }}
      </button>
    </div>
  </dialog>
</template>
<style scoped>
dialog {
  margin: auto;
  padding: 20px;
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-dialog);
  max-width: min(92vw, 400px);
  font-size: var(--text-body-size);
}
dialog::backdrop {
  background: var(--meowv-os-scrim);
}
div {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 20px;
  justify-content: flex-end;
}
button {
  background: var(--meowv-os-hover);
  border-radius: var(--radius-control-compact);
  padding: 6px 12px;
}
button:last-child {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
</style>

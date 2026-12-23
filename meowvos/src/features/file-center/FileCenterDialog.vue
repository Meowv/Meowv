<script setup lang="ts">
import type { Translate } from '@/i18n';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import type { FileDialog } from './center';

defineProps<{ state: FileDialog; t: Translate }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <MeowvOSModal
    :title="t('files.changed')"
    :close-label="t('common.close')"
    z-index="var(--system-layer-dialog)"
    :maximizable="false"
    :max-width="420"
    @close="$emit('close')"
  >
    <div class="file-panel flex flex-col gap-4 px-5 pt-3 pb-5 text-sm">
      <strong class="truncate" :title="state.name">{{ state.name }}</strong>
      <p>{{ t('files.conflict') }}</p>
      <div class="flex flex-wrap justify-end gap-2">
        <button class="meowv-os-secondary-button" @click="$emit('close')">
          {{ t('common.cancel') }}
        </button>
        <button class="meowv-os-danger-button" @click="state.finish('overwrite')">
          {{ t('files.overwrite') }}
        </button>
        <button class="meowv-os-primary-button" @click="state.finish('saveAs')">
          {{ t('files.saveAs') }}
        </button>
      </div>
    </div>
  </MeowvOSModal>
</template>

<style scoped>
.file-panel {
  max-height: calc(100dvh - 7rem);
  overflow: auto;
  color: var(--text);
}
</style>

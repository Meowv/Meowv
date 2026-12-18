<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Translate } from '@/i18n';
import { getSystemApp } from '@/domain/systemApps';
import { AppIcon } from '@/shared/icons';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import type { FileDialog } from './center';

const props = defineProps<{ state: FileDialog; t: Translate }>();
defineEmits<{ close: [] }>();
const selected = ref(props.state.kind === 'choose' ? props.state.handlers[0]?.appId : undefined);
const isPreview = computed(
  () =>
    props.state.kind === 'choose' &&
    props.state.handlers.find(({ appId }) => appId === selected.value)?.role === 'preview',
);
</script>

<template>
  <MeowvOSModal
    :title="t(state.kind === 'conflict' ? 'files.changed' : 'files.' + state.kind)"
    :close-label="t('common.close')"
    z-index="var(--system-layer-dialog)"
    :maximizable="false"
    :max-width="420"
    @close="$emit('close')"
  >
    <div class="file-panel flex flex-col gap-4 px-5 pt-3 pb-5 text-sm">
      <strong class="truncate" :title="state.name">{{ state.name }}</strong>
      <template v-if="state.kind === 'choose'">
        <div class="grid gap-1">
          <label
            v-for="{ appId, role } in state.handlers"
            :key="appId"
            class="file-row meowv-os-list-row flex items-center gap-3 p-2"
          >
            <input v-model="selected" type="radio" name="handler" :value="appId" />
            <AppIcon v-if="getSystemApp(appId)" :name="getSystemApp(appId)!.icon" size="32px" />
            <span class="flex-1 text-left">{{ t(getSystemApp(appId)?.titleKey ?? appId) }}</span>
            <small v-if="role === 'preview'" class="text-[var(--text-secondary)]">{{
              t('files.previewOnlyOnce')
            }}</small>
          </label>
        </div>
        <div class="flex flex-wrap justify-end gap-2">
          <button
            v-if="!isPreview"
            class="meowv-os-secondary-button"
            @click="state.finish(selected, true)"
          >
            {{ t('files.default') }}
          </button>
          <button class="meowv-os-primary-button" @click="state.finish(selected)">
            {{ t('files.once') }}
          </button>
        </div>
      </template>
      <template v-else>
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
      </template>
    </div>
  </MeowvOSModal>
</template>

<style scoped>
.file-panel {
  max-height: calc(100dvh - 7rem);
  overflow: auto;
  color: var(--text);
}
.file-row:has(:checked) {
  background: var(--meowv-os-selected);
}
.file-row:focus-visible,
.file-row:has(input:focus-visible) {
  background-color: var(--meowv-os-focus);
}
</style>

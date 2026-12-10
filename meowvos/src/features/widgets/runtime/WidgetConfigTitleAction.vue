<script setup lang="ts">
import type { WidgetConfigSaveState } from '../contract';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';

defineProps<{ t: Translate; saveState: WidgetConfigSaveState }>();
</script>

<template>
  <button
    type="button"
    class="meowv-os-title-confirm"
    :aria-label="t('desktop.save')"
    :title="t(saveState.validating || saveState.saving ? 'common.loading' : 'desktop.save')"
    :disabled="!saveState.save || !saveState.canSave || saveState.validating || saveState.saving"
    :aria-busy="saveState.validating || saveState.saving"
    data-no-drag
    data-widget-config-save
    @click.stop="saveState.save?.()"
  >
    <span
      v-if="saveState.validating || saveState.saving"
      class="size-3 rounded-full border border-current border-t-transparent motion-safe:animate-spin"
      aria-hidden="true"
    />
    <UiIcon v-else name="confirm" :size="16" :stroke="2" />
  </button>
</template>


<style scoped>
.meowv-os-title-confirm:disabled {
  cursor: default;
  opacity: 0.48;
}
</style>

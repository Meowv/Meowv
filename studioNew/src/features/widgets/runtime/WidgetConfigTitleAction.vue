<script setup lang="ts">
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';

defineProps<{ t: Translate; saveState: { save?: () => void } }>();
</script>

<template>
  <button
    type="button"
    class="studio-title-confirm"
    :aria-label="t('desktop.save')"
    :title="t('desktop.save')"
    data-no-drag
    data-widget-config-save
    @click.stop="saveState.save?.()"
  >
    <UiIcon name="confirm" :size="16" :stroke="2" />
  </button>
</template>

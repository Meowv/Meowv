<script setup lang="ts">
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { authTitleAction } from './authTitleAction';

defineProps<{ t: Translate }>();
const state = authTitleAction();
</script>

<template>
  <button
    type="button"
    class="meowv-os-title-confirm"
    :aria-label="state.label"
    :title="state.busy ? t('common.loading') : state.label"
    :disabled="!state.canSubmit || state.busy"
    :aria-busy="state.busy"
    data-no-drag
    data-auth-submit
    @click.stop="state.submit()"
  >
    <span
      v-if="state.busy"
      class="size-3 rounded-full border border-current border-t-transparent motion-safe:animate-spin"
      aria-hidden="true"
    />
    <UiIcon v-else name="confirm" :size="16" :stroke="2" />
  </button>
</template>

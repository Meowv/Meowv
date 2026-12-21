<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { createPoetryDetailState, type PoetryDetailState } from './poetryDetailState';
import { sample } from './poetry';
import { copyPoem, usePoetrySession } from './usePoetry';

const props = defineProps<{
  item: DesktopItem;
  t: Translate;
  detailState?: PoetryDetailState;
}>();
const reader = props.detailState ?? createPoetryDetailState();
const { state, refresh } = usePoetrySession(props);
const poem = computed(() => state.value?.poem ?? sample);

const MIN_SPIN_MS = 600;
const manualSpin = ref(false);
let spinTimer: ReturnType<typeof setTimeout> | undefined;
const spinning = computed(() => manualSpin.value || !!state.value?.loading);
function onRefreshClick() {
  manualSpin.value = true;
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => (manualSpin.value = false), MIN_SPIN_MS);
  void refresh(true);
}
onBeforeUnmount(() => clearTimeout(spinTimer));
</script>

<template>
  <span class="poetry-actions">
    <button
      v-if="poem.origin.translate?.length"
      type="button"
      class="poetry-action"
      :aria-label="t('widget.poetry.translate')"
      :title="t('widget.poetry.translate')"
      :aria-pressed="reader.translated"
      @click="reader.translated = !reader.translated"
    >
      <UiIcon name="language" :size="17" />
    </button>
    <button
      type="button"
      class="poetry-action"
      :aria-label="t('widget.poetry.copy')"
      :title="t('widget.poetry.copy')"
      @click="copyPoem(poem, t)"
    >
      <UiIcon name="copy" :size="17" />
    </button>
    <button
      type="button"
      class="poetry-action"
      :disabled="!state || state.loading || state.storageError"
      :aria-label="t('widget.poetry.next')"
      :title="t('widget.poetry.next')"
      :aria-busy="state?.loading ? 'true' : undefined"
      @click="onRefreshClick"
    >
      <UiIcon name="refresh" :size="17" class="shrink-0" :class="spinning ? 'animate-spin' : ''" />
    </button>
  </span>
</template>

<style scoped>
.poetry-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.poetry-action {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--control-size-compact);
  height: var(--control-size-compact);
  border: 0;
  border-radius: var(--radius-control-compact);
  background: transparent;
  color: var(--text-secondary);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
@media (hover: hover) {
  .poetry-action:hover:not(:disabled) {
    background: var(--meowv-os-hover);
    color: var(--text);
  }
}
.poetry-action[aria-pressed='true'] {
  background: var(--meowv-os-selected);
  color: var(--text);
}
.poetry-action:disabled {
  cursor: default;
}
.poetry-action:disabled:not([aria-busy='true']) {
  opacity: 0.45;
}
@media (pointer: coarse) {
  .poetry-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
</style>

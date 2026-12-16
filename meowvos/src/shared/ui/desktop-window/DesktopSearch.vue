<script setup lang="ts">
import { ref } from 'vue';
import { UiIcon } from '@/shared/icons';

defineProps<{ label: string; clearLabel: string }>();
defineEmits<{ keydown: [event: KeyboardEvent] }>();
const query = defineModel<string>({ required: true });
const input = ref<HTMLInputElement>();

function clear(): void {
  query.value = '';
  input.value?.focus();
}
</script>

<template>
  <div class="desktop-search">
    <UiIcon name="search" :size="16" aria-hidden="true" />
    <input
      ref="input"
      v-model="query"
      type="search"
      :aria-label="label"
      :placeholder="label"
      @keydown="$emit('keydown', $event)"
    />
    <button
      v-if="query"
      type="button"
      class="desktop-app-button desktop-app-button--icon"
      :aria-label="clearLabel"
      @click="clear"
    >
      <UiIcon name="close" :size="16" />
    </button>
  </div>
</template>

<style scoped>
.desktop-search {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: var(--desktop-search-height);
  padding-inline: 9px 4px;
  border-radius: var(--radius-control);
  background: var(--meowv-os-input-bg);
  color: var(--text-secondary);
  transition: background-color var(--duration-normal);
}
.desktop-search:focus-within {
  background: var(--meowv-os-focus);
}
.desktop-search input,
.desktop-search input:focus-visible {
  flex: 1;
  min-width: 0;
  height: 100%;
  background: transparent;
  color: var(--text);
  font-size: var(--text-body-size);
}
.desktop-search input::placeholder {
  color: var(--text-muted);
}
.desktop-search input::-webkit-search-cancel-button {
  appearance: none;
}
</style>

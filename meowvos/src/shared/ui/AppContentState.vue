<script setup lang="ts">
import { computed } from 'vue';
import { AppIcon, UiIcon } from '@/shared/icons';
import type { AppIconName, UiIconName } from '@/shared/icons/types';

type Kind = 'empty' | 'loading' | 'error';
const props = withDefaults(
  defineProps<{
    kind: Kind;
    label: string;
    detail?: string;
    icon?: UiIconName;
    appIcon?: AppIconName;
    layout?: 'panel' | 'inline';
    actionLabel?: string;
  }>(),
  { layout: 'panel' },
);
defineEmits<{ action: [] }>();

const icons: Record<Kind, UiIconName> = { empty: 'files', loading: 'loader', error: 'warning' };
const stateIcon = computed(() => props.icon ?? icons[props.kind]);
</script>

<template>
  <div class="app-content-state" :data-kind="kind" :data-layout="layout">
    <AppIcon v-if="appIcon" :name="appIcon" size="56px" />
    <UiIcon v-else :name="stateIcon" :size="layout === 'inline' ? 20 : 30" class="state-icon" />
    <div class="state-copy" role="status" aria-atomic="true">
      <h2 v-if="appIcon" class="state-label">{{ label }}</h2>
      <p v-else class="state-label">{{ label }}</p>
      <p v-if="detail" class="state-detail">{{ detail }}</p>
    </div>
    <button
      v-if="actionLabel"
      type="button"
      :class="kind === 'empty' ? 'meowv-os-primary-button' : 'meowv-os-secondary-button'"
      @click="$emit('action')"
    >
      {{ actionLabel }}
    </button>
  </div>
</template>

<style scoped>
.app-content-state {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  color: var(--text);
  font-size: var(--text-body-size);
}
.app-content-state[data-layout='panel'] {
  flex-direction: column;
  justify-content: safe center;
  padding-block: var(--space-6);
  text-align: center;
}
.app-content-state[data-layout='inline'] {
  flex: none;
  flex-wrap: wrap;
  margin: var(--space-2);
  background: var(--meowv-os-tile);
  border-radius: var(--radius-card);
}
.app-content-state[data-layout='inline'][data-kind='error'] {
  background: var(--meowv-os-danger-bg);
}
.state-icon {
  color: var(--meowv-os-accent);
}
[data-kind='error'] .state-icon {
  color: var(--meowv-os-danger);
}
.state-copy {
  min-width: 0;
  overflow-wrap: anywhere;
}
[data-layout='inline'] .state-copy {
  flex: 1 1 12rem;
}
h2.state-label {
  font-size: var(--text-headline-size);
}
.state-label {
  font-weight: 600;
}
.state-detail {
  margin-top: var(--space-1);
  color: var(--text-secondary);
}
.app-content-state button {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: no-preference) {
  [data-kind='loading'] .state-icon {
    animation: state-spin 1s linear infinite;
  }
}
@keyframes state-spin {
  to {
    transform: rotate(1turn);
  }
}
</style>

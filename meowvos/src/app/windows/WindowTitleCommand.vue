<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import type { WindowCommand } from '@/shared/windows/commands';

defineProps<{ entry: WindowCommand }>();
const emit = defineEmits<{ run: [id: string] }>();
function ignoreRepeatedActivation(event: KeyboardEvent) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}
</script>

<template>
  <button
    type="button"
    class="window-title-command meowv-os-control-glow"
    data-no-drag
    :data-window-command="entry.id"
    :aria-label="entry.label"
    :title="entry.label"
    :disabled="entry.enabled === false"
    :aria-expanded="entry.expanded"
    :aria-pressed="entry.expanded === undefined ? entry.checked : undefined"
    :aria-controls="entry.controls"
    @keydown="ignoreRepeatedActivation"
    @click.stop="emit('run', entry.id)"
  >
    <UiIcon v-if="entry.icon" :name="entry.icon" :size="18" aria-hidden="true" />
    <span v-if="!entry.icon || entry.showLabel">{{ entry.label }}</span>
  </button>
</template>

<style scoped>
.window-title-command {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: var(--control-size-compact);
  min-height: var(--control-size-compact);
  border-radius: var(--radius-control-compact);
  padding-inline: 5px;
  line-height: 1;
  font-size: var(--text-control-size);
}
.window-title-command span {
  overflow: hidden;
  max-width: 10em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.window-title-command:disabled {
  opacity: 0.45;
}
.window-title-command[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
.window-title-command:focus-visible {
  background: var(--meowv-os-focus);
}
@media (pointer: coarse) {
  .window-title-command {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
</style>

<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { useWindowCommands } from '@/shared/windows/commands';
import {
  CALCULATOR_MODES,
  type CalculatorMode,
  type CalculatorWindowState,
} from './calculatorState';

const { detailState, t } = defineProps<{ detailState: CalculatorWindowState; t: Translate }>();
const menu = shallowRef<{
  x: number;
  y: number;
  trigger: HTMLElement;
  portal: HTMLElement | 'body';
}>();
const icons = { basic: 'math-symbols', scientific: 'math-function', programmer: 'cpu' } as const;
const modes = computed<MenuEntry[]>(() =>
  CALCULATOR_MODES.map((mode) => ({
    id: mode,
    label: t('widget.calculator.mode.' + mode),
    icon: icons[mode],
    checked: detailState.mode === mode,
  })),
);

function toggleHistory(): void {
  detailState.historyOpen = !detailState.historyOpen;
}
useWindowCommands(() => [
  ...modes.value.map((mode) => ({
    id: 'view.mode.' + mode.id,
    section: 'view' as const,
    label: mode.label,
    icon: mode.icon,
    checked: mode.checked,
    radio: true,
    invoke: () => select(mode.id),
  })),
  {
    id: 'view.history',
    section: 'view',
    label: t('widget.calculator.history'),
    icon: 'restore',
    checked: detailState.historyOpen,
    invoke: toggleHistory,
  },
]);

function openModes(event: MouseEvent): void {
  if (menu.value) {
    menu.value = undefined;
    return;
  }
  const trigger = event.currentTarget as HTMLElement;
  const rect = trigger.getBoundingClientRect();
  menu.value = {
    x: rect.right - 172,
    y: rect.bottom + 6,
    trigger,
    portal: trigger.closest<HTMLElement>('[data-window-host]') ?? 'body',
  };
}

function select(mode: string): void {
  detailState.mode = mode as CalculatorMode;
  menu.value = undefined;
}
</script>

<template>
  <div
    class="flex items-center gap-1.5"
    data-calculator-title-actions
    data-ignore-space-lock
    :data-calculator-history-open="detailState.historyOpen ? '' : undefined"
  >
    <div class="calculator-history-actions flex gap-1.5">
      <button
        v-if="detailState.historyOpen"
        type="button"
        class="calculator-title-button"
        :disabled="!detailState.canDeleteHistory"
        :aria-label="t('widget.calculator.deleteSelectedHistory')"
        :title="t('widget.calculator.deleteSelectedHistory')"
        @click="detailState.deleteSelectedHistory?.()"
      >
        <UiIcon name="delete" :size="16" />
      </button>
      <button
        type="button"
        class="calculator-title-button"
        :aria-label="t('widget.calculator.history')"
        :aria-pressed="detailState.historyOpen"
        :title="t('widget.calculator.history')"
        data-calculator-history-toggle
        @click="toggleHistory"
      >
        <UiIcon name="layout-sidebar" :size="17" />
      </button>
    </div>
    <button
      type="button"
      class="calculator-title-button"
      :aria-label="t('widget.calculator.switchMode')"
      :title="t('widget.calculator.switchMode')"
      :aria-expanded="!!menu"
      aria-haspopup="menu"
      data-calculator-mode-toggle
      @click="openModes"
    >
      <UiIcon :name="icons[detailState.mode]" :size="17" />
    </button>
    <Teleport v-if="menu" :to="menu.portal">
      <ContextMenu
        data-ignore-space-lock
        :x="menu.x"
        :y="menu.y"
        :entries="modes"
        :return-target="menu.trigger"
        :anchor="menu.trigger"
        :min-width="172"
        @select="select"
        @close="menu = undefined"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.calculator-title-button {
  display: inline-flex;
  height: 36px;
  min-width: 36px;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border: 1px solid light-dark(rgb(0 0 0 / 10%), rgb(255 255 255 / 10%));
  border-radius: 50%;
  background: light-dark(#e6e3df, #424442);
  color: light-dark(#242424, #f6f6f6);
}
.calculator-title-button:is(:hover, [aria-pressed='true'], [aria-expanded='true']):not(:disabled) {
  background: var(--meowv-os-selected);
}
.calculator-title-button:disabled {
  opacity: 0.45;
}
@media (min-width: 768px) {
  [data-calculator-history-open] .calculator-history-actions {
    position: absolute;
    right: min(calc(100% - 168px), calc(100% - min(240px, 44%) + 8px));
    top: 50%;
    transform: translateY(-50%);
  }
}
</style>

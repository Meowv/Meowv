<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';

const props = defineProps<{ stageEnabled: boolean; disabled?: boolean; t: Translate }>();
const emit = defineEmits<{ stage: [value: boolean]; settings: [] }>();
const anchor = ref<HTMLButtonElement>();
const root = ref<HTMLElement>();
const panel = ref<HTMLElement>();
const open = ref(false);

function close(restoreFocus = false): void {
  open.value = false;
  if (restoreFocus) anchor.value?.focus({ preventScroll: true });
}

function outside(event: PointerEvent): void {
  if (event.target instanceof Node && !root.value?.contains(event.target)) close();
}

function toggle(): void {
  if (open.value) close(true);
  else {
    open.value = true;
    void nextTick(() => panel.value?.querySelector('button')?.focus({ preventScroll: true }));
  }
}

function settings(): void {
  close(true);
  emit('settings');
}

watch(open, (visible) => {
  if (visible) document.addEventListener('pointerdown', outside, true);
  else document.removeEventListener('pointerdown', outside, true);
});
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) close();
  },
);
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true));
</script>

<template>
  <div
    v-show="!disabled"
    ref="root"
    class="absolute top-4 right-[4.25rem] z-[280]"
    data-control-center
  >
    <button
      ref="anchor"
      type="button"
      data-control-center-toggle
      :aria-label="t('desktop.controlCenter')"
      :aria-expanded="open"
      :title="t('desktop.controlCenter')"
      class="flex size-10 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white/70"
      @click="toggle"
      @keydown.esc.prevent.stop="close(true)"
    >
      <svg
        aria-hidden="true"
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
      >
        <rect x="3" y="4" width="18" height="6" rx="3" />
        <rect x="3" y="14" width="18" height="6" rx="3" />
        <circle cx="8" cy="7" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="16" cy="17" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    </button>
    <div
      v-if="open"
      ref="panel"
      role="group"
      :aria-label="t('desktop.controlCenter')"
      class="absolute top-full right-0 mt-2 w-56 rounded-2xl bg-slate-900/85 p-1.5 shadow-xl backdrop-blur-xl"
      @keydown.esc.prevent.stop="close(true)"
    >
      <SettingSwitch
        :label="t('stage.manager')"
        :checked="stageEnabled"
        data-control-stage-manager
        @change="emit('stage', $event)"
      />
      <button
        type="button"
        data-control-open-settings
        class="w-full rounded-xl px-3 py-2.5 text-left text-sm text-white/80 hover:bg-white/[0.07] focus-visible:outline-2 focus-visible:outline-white/70"
        @click="settings"
      >
        {{ t('desktop.settings') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { UiIcon, type UiIconName } from '@/shared/icons';
import { computed, ref } from 'vue'
import type { SyncConflict, SyncStrategy } from './types'
import { usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag'
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow'

/**
 * 三方冲突对话框：合并、保留云端、保留本地。
 *
 * 两侧条目数始终显示，且不替用户选择赢家。按下按钮前布局不变，
 * 因此关闭标签页不会丢失任何一方的数据。
 */
const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
  conflict: SyncConflict
  busy: boolean
}>()

const emit = defineEmits<{ (event: 'resolve', strategy: SyncStrategy): void }>()

const panel = ref<HTMLElement | null>(null)
const header = ref<HTMLElement | null>(null)
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(header)
const geometry = usePopupGeometry(panel)
const panelStyle = computed(() => ({
  ...geometry.style.value,
  width: 'clamp(1px, calc(100dvw - 32px), 448px)',
  height: `${Math.min(620, Math.max(420, geometry.viewport.value.height - 96), Math.max(1, geometry.viewport.value.height - 32))}px`,
  zIndex: 1,
}))
const { onPointerDown } = usePopupDrag({
  handle: header,
  getRect: () => ({ ...geometry.rect.value }),
  setRect: (rect) => { geometry.rect.value = rect },
  viewport: geometry.viewport,
})

const choices: Array<{
  key: SyncStrategy
  icon: UiIconName
  colour: string
  background: string
}> = [
  {
    key: 'cloudOverwriteLocal',
    icon: 'download',
    colour: 'text-[var(--meowv-os-accent)]',
    background: 'bg-[var(--meowv-os-accent)]/20',
  },
  {
    key: 'localOverwriteCloud',
    icon: 'upload',
    colour: 'text-[var(--meowv-os-warning)]',
    background: 'bg-[var(--meowv-os-selected)]',
  },
]

</script>

<template>
  <div class="pointer-events-auto fixed inset-0 z-[260] flex items-center justify-center p-4" data-sync-conflict>
    <div class="absolute inset-0 animate-fadeIn bg-[var(--meowv-os-scrim)] backdrop-blur-sm" />

    <div
      ref="panel"
      class="meowv-os-modal-panel animate-scaleIn relative flex max-h-full w-full flex-col overflow-hidden rounded-[var(--radius-dialog)] border md:rounded-[var(--radius-dialog-md)]"
      :style="panelStyle"
      role="dialog"
      aria-modal="true"
      :aria-label="props.t('sync.conflictTitle')"
    >
      <div
        ref="header"
        class="relative isolate flex h-12 shrink-0 items-center justify-center overflow-hidden border-b border-transparent bg-[var(--meowv-os-tile)] px-3 md:h-14"
        data-popup-drag-handle
        @pointerdown.capture="clearGlow"
        @pointerdown="onPointerDown"
        @pointermove="moveGlow"
        @pointerleave="clearGlow"
      >
        <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
        <span class="text-[13px] font-semibold text-[var(--text-secondary)]">{{ props.t('sync.conflictTitle') }}</span>
      </div>

      <div class="desktop-scrollbar min-h-0 flex-1 overflow-y-auto p-6 md:p-8">
        <div class="mb-6 text-center">
          <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-transparent bg-[var(--meowv-os-tile)]">
            <UiIcon name="warning" :size="28" class="text-[var(--meowv-os-warning)]" />
          </div>
          <p class="text-[13px] leading-relaxed text-[var(--text-secondary)]">{{ props.t('sync.conflictDesc') }}</p>
        </div>

        <div class="mb-6 flex gap-3">
          <div class="flex-1 rounded-xl border border-transparent bg-[var(--meowv-os-tile)] p-3 text-center">
            <p class="mb-1 text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{{ props.t('sync.localData') }}</p>
            <p class="text-xl font-bold text-[var(--text)]">{{ props.conflict.localCount }}</p>
            <p class="text-[11px] text-[var(--text-muted)]">{{ props.t('sync.items') }}</p>
          </div>
          <div class="flex-1 rounded-xl border border-transparent bg-[var(--meowv-os-tile)] p-3 text-center">
            <p class="mb-1 text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{{ props.t('sync.cloudData') }}</p>
            <p class="text-xl font-bold text-[var(--text)]">{{ props.conflict.remoteCount }}</p>
            <p class="text-[11px] text-[var(--text-muted)]">{{ props.t('sync.items') }}</p>
          </div>
        </div>

        <div class="space-y-3" :data-sync-strategies="choices.length">
          <button
            v-for="choice in choices"
            :key="choice.key"
            type="button"
            :disabled="props.busy"
            :data-sync-strategy="choice.key"
            class="w-full rounded-xl border border-transparent bg-[var(--meowv-os-tile)] p-4 text-left transition-all hover:bg-[var(--meowv-os-hover)] active:scale-[0.98] disabled:opacity-50"
            @click="emit('resolve', choice.key)"
          >
            <span class="flex items-center gap-3">
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                :class="[choice.background, choice.colour]"
              >
                <UiIcon :name="choice.icon" :size="24" />
              </span>
              <span class="min-w-0">
                <span class="block text-[13px] font-semibold text-[var(--text)]">{{ props.t(`sync.${choice.key}`) }}</span>
                <span class="block text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {{ props.t(`sync.${choice.key}Desc`) }}
                </span>
              </span>
            </span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

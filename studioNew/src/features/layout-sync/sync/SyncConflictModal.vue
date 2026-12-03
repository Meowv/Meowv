<script setup lang="ts">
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
  width: '448px',
  height: `${Math.max(420, Math.min(620, geometry.viewport.value.height - 96))}px`,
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
  icon: string
  colour: string
  background: string
}> = [
  {
    key: 'cloudOverwriteLocal',
    icon: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    colour: 'text-[var(--accent)]',
    background: 'bg-[var(--accent)]/20',
  },
  {
    key: 'localOverwriteCloud',
    icon: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    colour: 'text-orange-400',
    background: 'bg-orange-500/20',
  },
]

</script>

<template>
  <div class="pointer-events-auto fixed inset-0 z-[260] flex items-center justify-center p-4" data-sync-conflict>
    <div class="absolute inset-0 animate-fadeIn bg-black/40 backdrop-blur-sm" />

    <div
      ref="panel"
      class="desktop-glass-light animate-scaleIn relative flex max-h-full w-full flex-col overflow-hidden rounded-[1.5rem] border border-transparent bg-black/40 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl md:rounded-[2rem]"
      :style="panelStyle"
      role="dialog"
      aria-modal="true"
      :aria-label="props.t('sync.conflictTitle')"
    >
      <div
        ref="header"
        class="relative isolate flex h-12 shrink-0 items-center justify-center overflow-hidden border-b border-transparent bg-white/[0.02] px-3 md:h-14"
        data-popup-drag-handle
        @pointerdown.capture="clearGlow"
        @pointerdown="onPointerDown"
        @pointermove="moveGlow"
        @pointerleave="clearGlow"
      >
        <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
        <span class="text-[13px] font-semibold text-white/70">{{ props.t('sync.conflictTitle') }}</span>
      </div>

      <div class="desktop-scrollbar flex-1 overflow-y-auto p-6 md:p-8">
        <div class="mb-6 text-center">
          <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-amber-400"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <p class="text-[13px] leading-relaxed text-white/60">{{ props.t('sync.conflictDesc') }}</p>
        </div>

        <div class="mb-6 flex gap-3">
          <div class="flex-1 rounded-xl border border-transparent bg-white/5 p-3 text-center">
            <p class="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/40">{{ props.t('sync.localData') }}</p>
            <p class="text-xl font-bold text-white">{{ props.conflict.localCount }}</p>
            <p class="text-[11px] text-white/40">{{ props.t('sync.items') }}</p>
          </div>
          <div class="flex-1 rounded-xl border border-transparent bg-white/5 p-3 text-center">
            <p class="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/40">{{ props.t('sync.cloudData') }}</p>
            <p class="text-xl font-bold text-white">{{ props.conflict.remoteCount }}</p>
            <p class="text-[11px] text-white/40">{{ props.t('sync.items') }}</p>
          </div>
        </div>

        <div class="space-y-3" :data-sync-strategies="choices.length">
          <button
            v-for="choice in choices"
            :key="choice.key"
            type="button"
            :disabled="props.busy"
            :data-sync-strategy="choice.key"
            class="w-full rounded-xl border border-transparent bg-white/5 p-4 text-left transition-all hover:bg-white/10 active:scale-[0.98] disabled:opacity-50"
            @click="emit('resolve', choice.key)"
          >
            <span class="flex items-center gap-3">
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                :class="[choice.background, choice.colour]"
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path :d="choice.icon" />
                </svg>
              </span>
              <span class="min-w-0">
                <span class="block text-[13px] font-semibold text-white/85">{{ props.t(`sync.${choice.key}`) }}</span>
                <span class="block text-[11px] leading-relaxed text-white/45">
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

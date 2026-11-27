<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { MenuEntry } from '../desktop/menuTypes'

/**
 * Glass context menu.
 *
 * Visual values from `tokens.md` §4 / `Desktop.tsx:2497-2582`: 190px minimum width, 14px radius,
 * `py-1.5`, 13px rows, an 8% divider, 11px uppercase group labels and a red destructive row.
 *
 * The original measured the rendered menu and clamped it to `8px` from each viewport edge after
 * mount; doing the same here is what stops a right-click near the bottom-right corner from opening
 * a menu that is half off-screen.
 */

const props = defineProps<{
  x: number
  y: number
  entries: MenuEntry[]
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'close'): void
}>()

const menuRef = ref<HTMLElement | null>(null)
const position = ref({ left: props.x, top: props.y })

const PAD = 8

function clampToViewport(): void {
  const element = menuRef.value
  if (!element) return
  const rect = element.getBoundingClientRect()

  const left = Math.max(PAD, Math.min(props.x, window.innerWidth - rect.width - PAD))
  const top = Math.max(PAD, Math.min(props.y, window.innerHeight - rect.height - PAD))
  position.value = { left, top }
}

function onPointerDown(event: PointerEvent): void {
  if (menuRef.value?.contains(event.target as Node)) return
  emit('close')
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  clampToViewport()
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    ref="menuRef"
    class="context-menu-glass animate-scaleIn fixed z-[210] min-w-[190px] rounded-[14px] py-1.5"
    :style="{ left: `${position.left}px`, top: `${position.top}px` }"
    role="menu"
  >
    <template v-for="entry in entries" :key="entry.id">
      <p v-if="entry.groupLabel" class="px-4 pb-1 pt-2 text-[11px] uppercase tracking-wide text-white/35">
        {{ entry.groupLabel }}
      </p>
      <div v-if="entry.divider" class="mx-2.5 my-1 h-[1px] bg-white/[0.08]" />

      <button
        type="button"
        class="mx-0 flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] transition-colors"
        :class="[
          entry.danger
            ? 'text-red-400 hover:bg-red-500/[0.12]'
            : entry.disabled
              ? 'cursor-not-allowed text-white/30'
              : 'text-white/90 hover:bg-white/[0.12]',
        ]"
        role="menuitem"
        :disabled="entry.disabled"
        @click="!entry.disabled && emit('select', entry.id)"
      >
        <span class="flex-1 truncate">{{ entry.label }}</span>
        <span v-if="entry.hint" class="shrink-0 text-[11px] text-white/30">{{ entry.hint }}</span>
      </button>
    </template>
  </div>
</template>

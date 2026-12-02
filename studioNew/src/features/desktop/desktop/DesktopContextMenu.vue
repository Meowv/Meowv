<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { MenuEntry } from '../desktop/menuTypes'
import { usePopupDrag } from '@/shared/composables/usePopupDrag'

/**
 * 玻璃拟态右键菜单。
 *
 * 视觉参数取自 `tokens.md` §4 / `Desktop.tsx:2497-2582`：最小宽 190px、圆角 14px、
 * `py-1.5`、行高 13px、8% 分割线、11px 大写分组标题与红色危险操作。
 *
 * 挂载后测量菜单并限制在距视口边缘 8px 内，避免靠近右下角时菜单半屏外。
 */

const props = defineProps<{
  x: number
  y: number
  entries: MenuEntry[]
  minWidth?: number
}>()

const emit = defineEmits<{
  (event: 'select', id: string): void
  (event: 'close'): void
}>()

const menuRef = ref<HTMLElement | null>(null)
const position = ref({ left: props.x, top: props.y })
const { onPointerDown } = usePopupDrag({
  handle: menuRef,
  getRect: () => ({
    x: position.value.left,
    y: position.value.top,
    width: menuRef.value?.offsetWidth ?? 0,
    height: menuRef.value?.offsetHeight ?? 0,
  }),
  setRect: (rect) => { position.value = { left: rect.x, top: rect.y } },
  // 菜单项保持点击语义；只有分组标题、分隔线和空白区域可拖动。
  ignoreSelector: 'button, input, [data-no-drag]',
})
const itemRefs = new Map<string, HTMLElement>()
let returnFocus: HTMLElement | null = null

const PAD = 8

function clampToViewport(): void {
  const element = menuRef.value
  if (!element) return
  const left = Math.max(PAD, Math.min(props.x, window.innerWidth - element.offsetWidth - PAD))
  const top = Math.max(PAD, Math.min(props.y, window.innerHeight - element.offsetHeight - PAD))
  position.value = { left, top }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (menuRef.value?.contains(event.target as Node)) return
  emit('close')
}

function setItemRef(id: string, element: Element | null): void {
  if (element instanceof HTMLElement) itemRefs.set(id, element)
  else itemRefs.delete(id)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }

  const enabled = props.entries
    .filter((entry) => !entry.disabled)
    .map((entry) => itemRefs.get(entry.id))
    .filter((item): item is HTMLElement => item !== undefined)
  if (enabled.length === 0) return
  const current = enabled.indexOf(document.activeElement as HTMLElement)
  let next: number | null = null
  if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % enabled.length
  if (event.key === 'ArrowUp') next = current < 0 ? enabled.length - 1 : (current - 1 + enabled.length) % enabled.length
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = enabled.length - 1
  if (next !== null) {
    event.preventDefault()
    enabled[next]?.focus()
  }
}

onMounted(() => {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  clampToViewport()
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('keydown', onKeydown)
  requestAnimationFrame(() => {
    const first = props.entries.find((entry) => !entry.disabled)
    if (first) itemRefs.get(first.id)?.focus({ preventScroll: true })
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onKeydown)
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
})
</script>

<template>
  <div
    ref="menuRef"
    class="context-menu-glass desktop-glass-light animate-scaleIn fixed z-[210] max-h-[70vh] overflow-y-auto rounded-[14px] py-1.5 no-scrollbar"
    :style="{ left: `${position.left}px`, top: `${position.top}px`, minWidth: `${minWidth ?? 190}px` }"
    role="menu"
    tabindex="-1"
    data-popup-drag-handle
    @pointerdown="onPointerDown"
  >
    <template v-for="entry in entries" :key="entry.id">
      <p v-if="entry.groupLabel" class="px-4 pb-1 pt-1.5 text-[11px] uppercase tracking-wide text-white/35">
        {{ entry.groupLabel }}
      </p>
      <div v-if="entry.divider" class="mx-2.5 my-1 h-[1px] bg-white/[0.08]" />

      <button
        :ref="(element) => setItemRef(entry.id, element as Element | null)"
        type="button"
        class="mx-0 flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] transition-colors focus-visible:outline-none"
        :class="[
          entry.danger
            ? 'text-red-400 hover:bg-red-500/[0.12] focus-visible:bg-red-500/[0.12]'
            : entry.disabled
              ? 'cursor-not-allowed text-white/30'
              : 'text-white/90 hover:bg-white/[0.12] focus-visible:bg-white/[0.12]',
        ]"
        :role="entry.checked === undefined ? 'menuitem' : 'menuitemradio'"
        :aria-checked="entry.checked === undefined ? undefined : entry.checked"
        :aria-disabled="entry.disabled ? 'true' : undefined"
        :disabled="entry.disabled"
        @click="!entry.disabled && emit('select', entry.id)"
      >
        <svg
          v-if="entry.icon"
          class="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path v-for="path in entry.icon" :key="path" :d="path" />
        </svg>
        <span class="flex-1 truncate">{{ entry.label }}</span>
        <span v-if="entry.checked" class="shrink-0 text-[13px] text-[#72d565]" aria-hidden="true">✓</span>
        <span v-if="entry.hint" class="shrink-0 text-[11px] text-white/30">{{ entry.hint }}</span>
      </button>
    </template>
  </div>
</template>

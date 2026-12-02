<script setup lang="ts">
import { defaultT } from '@/features/desktop/i18n/messages'
import { ref } from 'vue'
import { dismissToast, toastItems, type ToastItem, type ToastKind } from '@/shared/composables/useToast'
import { usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag'

withDefaults(
  defineProps<{
    regionLabel?: string
    closeLabel?: string
  }>(),
  {
    regionLabel: defaultT('common.toastRegion'),
    closeLabel: defaultT('common.toastClose'),
  },
)

/**
 * 右上角全局提示。Teleport 到 body，避免被窗口的 transform 与 overflow 裁剪；
 * 队列本身只做展示，显示/消失逻辑集中在 useToast。
 */
const stackRef = ref<HTMLElement | null>(null)
const geometry = usePopupGeometry(stackRef, { anchor: 'top-right' })
const hasMoved = ref(false)
const { onPointerDown } = usePopupDrag({
  handle: stackRef,
  getRect: () => {
    const bounds = stackRef.value?.getBoundingClientRect()
    if (!bounds) return { ...geometry.rect.value }
    const { x, y, width, height } = bounds
    return { x, y, width, height }
  },
  setRect: (rect) => {
    geometry.rect.value = rect
    hasMoved.value = true
  },
  viewport: geometry.viewport,
  // 操作按钮与关闭按钮保持点击语义。
  ignoreSelector: 'button, [data-no-drag]',
})

const glyphs: Record<ToastKind, string> = {
  info: 'M12 16v-4m0-4h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  success: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 12l3 3 5-6',
  warning: 'M12 9v4m0 4h.01M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  error: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM15 9l-6 6m0-6 6 6',
}

function runAction(item: ToastItem): void {
  const action = item.action
  dismissToast(item.id)
  action?.run()
}
</script>

<template>
  <Teleport to="body">
    <div
      ref="stackRef"
      class="toast-stack"
      :style="hasMoved ? { ...geometry.style.value, right: 'auto' } : undefined"
      role="region"
      :aria-label="regionLabel"
      data-popup-drag-handle
      @pointerdown="onPointerDown"
    >
      <TransitionGroup name="toast">
        <div
          v-for="item in toastItems"
          :key="item.id"
          class="toast"
          :class="`toast--${item.kind}`"
          role="status"
          :aria-live="item.kind === 'error' ? 'assertive' : 'polite'"
        >
          <svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path :d="glyphs[item.kind]" />
          </svg>
          <span class="toast__text">{{ item.message }}</span>
          <button v-if="item.action" type="button" class="toast__action" @click="runAction(item)">
            {{ item.action.label }}
          </button>
          <button type="button" class="toast__close" :aria-label="closeLabel" @click="dismissToast(item.id)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 700;
  display: flex;
  width: min(380px, calc(100vw - 2rem));
  flex-direction: column;
  align-items: flex-end;
  gap: 0.5rem;
  pointer-events: none;
}

.toast {
  position: relative;
  display: flex;
  width: fit-content;
  max-width: 100%;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.75rem 0.75rem 0.75rem 0.875rem;
  border: 1px solid var(--glass-border, rgb(255 255 255 / 10%));
  border-radius: 12px;
  background: rgb(30 30 30 / 55%);
  -webkit-backdrop-filter: saturate(180%) blur(40px);
  backdrop-filter: saturate(180%) blur(40px);
  box-shadow:
    0 0 0 0.5px rgb(255 255 255 / 6%),
    0 12px 40px rgb(0 0 0 / 45%),
    inset 0 0.5px 0 rgb(255 255 255 / 12%);
  color: rgb(255 255 255 / 88%);
  font-size: 12px;
  line-height: 1.5;
  pointer-events: auto;
}

.toast__icon {
  width: 16px;
  height: 16px;
  flex: none;
  margin-top: 1px;
  color: var(--text-muted, #aab1c0);
}

.toast__text {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}

.toast__action {
  flex: none;
  border: 1px solid rgb(255 255 255 / 16%);
  border-radius: 7px;
  background: rgb(255 255 255 / 8%);
  color: inherit;
  cursor: pointer;
  padding: 0.15rem 0.5rem;
  font-size: 11px;
}

.toast__action:hover {
  background: rgb(255 255 255 / 16%);
}

.toast__close {
  display: grid;
  width: 18px;
  height: 18px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: rgb(255 255 255 / 45%);
  cursor: pointer;
  padding: 0;
}

.toast__close:hover {
  background: rgb(255 255 255 / 10%);
  color: rgb(255 255 255 / 85%);
}

.toast__close svg {
  width: 12px;
  height: 12px;
}

.toast--info {
  border-color: rgb(110 168 254 / 32%);
}

.toast--info .toast__icon {
  color: #8bbcff;
}

.toast--success {
  border-color: rgb(114 213 101 / 32%);
}

.toast--success .toast__icon {
  color: #8fdc85;
}

.toast--warning {
  border-color: rgb(255 193 7 / 32%);
}

.toast--warning .toast__icon {
  color: #ffd166;
}

.toast--error {
  border-color: rgb(255 105 105 / 36%);
}

.toast--error .toast__icon {
  color: #ff8e8e;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px) scale(0.96);
}

.toast-leave-active {
  position: absolute;
  right: 0;
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active {
    transition: none;
  }
}
</style>

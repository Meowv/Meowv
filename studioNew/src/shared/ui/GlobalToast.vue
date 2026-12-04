<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { defaultT } from '@/i18n'
import { ref } from 'vue'
import { dismissToast, toastItems, type ToastItem } from '@/shared/composables/useToast'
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
          class="toast studio-glass-surface"
          :class="`toast--${item.kind}`"
          role="status"
          :aria-live="item.kind === 'error' ? 'assertive' : 'polite'"
        >
          <UiIcon :name="item.kind" :size="18" class="toast__icon" />
          <span class="toast__text">{{ item.message }}</span>
          <button v-if="item.action" type="button" class="toast__action studio-control-glow" @click="runAction(item)">
            {{ item.action.label }}
          </button>
          <button type="button" class="toast__close studio-control-glow" :aria-label="closeLabel" @click="dismissToast(item.id)">
            <UiIcon name="close" :size="16" />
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
  --studio-glass-surface: rgb(24 28 37 / 72%);
  --glass-border: rgb(255 255 255 / 10%);
  position: relative;
  display: flex;
  width: fit-content;
  max-width: 100%;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.875rem 0.75rem 1rem;
  border: 1px solid var(--glass-border);
  border-radius: var(--radius-menu, 14px);
  box-shadow: var(--glass-shadow, 0 8px 32px rgb(0 0 0 / 30%));
  color: rgb(255 255 255 / 90%);
  font-size: 12px;
  line-height: 1.5;
  pointer-events: auto;
}

.toast::before {
  position: absolute;
  top: 12px;
  bottom: 12px;
  left: 0;
  width: 2px;
  border-radius: 999px;
  background: var(--toast-tone, var(--glass-border));
  content: '';
}

.toast__icon {
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--toast-tone, var(--text-muted, #aab1c0));
}

.toast__text {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}

.toast__action {
  flex: none;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 8px;
  background-color: rgb(255 255 255 / 8%);
  color: rgb(255 255 255 / 88%);
  cursor: pointer;
  padding: 0.3rem 0.625rem;
  font-size: 11px;
  line-height: 1.4;
  transition:
    background-color 150ms ease,
    border-color 150ms ease;
}

.toast__action:hover {
  border-color: rgb(255 255 255 / 18%);
  background-color: rgb(255 255 255 / 14%);
}

.toast__action:focus-visible {
  outline: 2px solid var(--toast-tone, var(--accent));
  outline-offset: 2px;
}

.toast__close {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background-color: transparent;
  color: rgb(255 255 255 / 50%);
  cursor: pointer;
  padding: 0;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.toast__close:hover {
  background-color: rgb(255 255 255 / 12%);
  color: rgb(255 255 255 / 90%);
}

.toast__close:focus-visible {
  outline: 2px solid var(--toast-tone, var(--accent));
  outline-offset: 2px;
}

.toast__close svg {
  width: 12px;
  height: 12px;
}

.toast--info {
  --toast-tone: var(--accent);
}

.toast--success {
  --toast-tone: #8fdc85;
}

.toast--warning {
  --toast-tone: #ffd166;
}

.toast--error {
  --toast-tone: #ff8e8e;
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
  .toast-leave-active,
  .toast__action,
  .toast__close {
    transition: none;
  }
}
</style>

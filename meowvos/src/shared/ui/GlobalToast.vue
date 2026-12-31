<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { defaultT } from '@/i18n';
import { inject, onBeforeUnmount, onBeforeUpdate, ref } from 'vue';
import {
  dismissToast,
  overlaysLocked,
  pauseToast,
  resumeToast,
  toastItems,
  type ToastItem,
} from '@/shared/composables/useToast';
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve';
import { usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag';

withDefaults(
  defineProps<{
    regionLabel?: string;
    closeLabel?: string;
    target?: HTMLElement | string;
  }>(),
  {
    regionLabel: defaultT('common.toastRegion'),
    closeLabel: defaultT('common.toastClose'),
    target: 'body',
  },
);

const stackRef = ref<HTMLElement | null>(null);
const dissolve = inject(ITEM_DISSOLVE, null);
const geometry = usePopupGeometry(stackRef, { anchor: 'top-right' });
const hasMoved = ref(false);
const { onPointerDown } = usePopupDrag({
  handle: stackRef,
  getRect: () => {
    const bounds = stackRef.value?.getBoundingClientRect();
    if (!bounds) return { ...geometry.rect.value };
    const { x, y, width, height } = bounds;
    return { x, y, width, height };
  },
  setRect: (rect) => {
    geometry.rect.value = rect;
    hasMoved.value = true;
  },
  viewport: geometry.viewport,
  ignoreSelector: 'button, [data-no-drag]',
});

function runAction(item: ToastItem): void {
  const action = item.action;
  dismissToast(item.id, 'action');
  action?.run();
}

function closeToast(event: MouseEvent, item: ToastItem): void {
  const toast = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.toast');
  const snapshot = dissolve?.capture(toast);
  dismissToast(item.id);
  if (snapshot) dissolve?.playCaptured(`toast:${item.id}`, snapshot);
}

function onPointerEnter(event: PointerEvent, id: number): void {
  if (event.pointerType !== 'touch') pauseToast(id, 'hover');
}

function onFocusOut(event: FocusEvent, id: number): void {
  const toast = event.currentTarget as HTMLElement;
  if (!(event.relatedTarget instanceof Node) || !toast.contains(event.relatedTarget)) {
    resumeToast(id, 'focus');
  }
}

const previousTops = new WeakMap<HTMLElement, number>();
onBeforeUpdate(() => {
  // Record the queue positions before multiple leaving cards can change the layout.
  for (const child of stackRef.value?.children ?? []) {
    if (child instanceof HTMLElement) previousTops.set(child, child.offsetTop);
  }
});

function pinLeavingToast(element: Element): void {
  if (!(element instanceof HTMLElement)) return;
  element.style.top = `${previousTops.get(element) ?? element.offsetTop}px`;
  element.inert = true;
}

onBeforeUnmount(() => {
  for (const { id } of toastItems.value) {
    resumeToast(id, 'hover');
    resumeToast(id, 'focus');
  }
});
</script>

<template>
  <Teleport :to="target">
    <div
      v-show="!overlaysLocked"
      ref="stackRef"
      class="toast-stack"
      :style="hasMoved ? { ...geometry.style.value, right: 'auto' } : undefined"
      role="region"
      :aria-label="regionLabel"
      :inert="toastItems.length === 0"
      data-popup-drag-handle
      @pointerdown="onPointerDown"
    >
      <TransitionGroup name="toast" @before-leave="pinLeavingToast">
        <div
          v-for="item in toastItems"
          :key="item.id"
          class="toast meowv-os-notification-glass"
          :role="item.kind === 'error' ? 'alert' : 'status'"
          @pointerenter="onPointerEnter($event, item.id)"
          @pointerleave="resumeToast(item.id, 'hover')"
          @focusin="pauseToast(item.id, 'focus')"
          @focusout="onFocusOut($event, item.id)"
        >
          <span class="toast__text">{{ item.message }}</span>
          <button v-if="item.action" type="button" class="toast__action" @click="runAction(item)">
            {{ item.action.label }}
          </button>
          <button
            type="button"
            class="toast__close"
            :aria-label="closeLabel"
            @click="closeToast($event, item)"
          >
            <UiIcon name="close" :size="12" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: calc(
    var(--notification-inset) + var(--notification-top-offset, 0px) + env(safe-area-inset-top, 0px)
  );
  right: calc(var(--notification-inset) + env(safe-area-inset-right, 0px));
  z-index: var(--system-layer-toast);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  width: min(
    var(--notification-width),
    calc(
      100dvw - 2 * var(--notification-inset) - env(safe-area-inset-left, 0px) -
        env(safe-area-inset-right, 0px)
    )
  );
  gap: var(--notification-gap);
  pointer-events: none;
}

:global(body:has([data-system-menu-bar])) .toast-stack {
  --notification-top-offset: var(--system-menu-bar-height);
}

:global(body:has(.shell__header):not(:has([data-system-menu-bar]))) .toast-stack {
  --notification-top-offset: 3.5rem;
}

.toast {
  position: relative;
  display: flex;
  width: fit-content;
  max-width: 100%;
  min-height: var(--notification-min-height);
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  font-size: var(--text-body-size);
  font-weight: 500;
  line-height: 1.5;
  pointer-events: auto;
}

.toast__text {
  min-width: 0;
  flex: 1;
  max-block-size: max(1lh, 10dvh);
  overflow: hidden auto;
  overscroll-behavior: contain;
  overflow-wrap: break-word;
  text-wrap: pretty;
}

.toast__action,
.toast__close {
  border: 1px solid var(--notification-edge);
  background: var(--notification-control);
  color: inherit;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    scale 100ms ease;
}

.toast__action:hover,
.toast__close:hover {
  background: var(--notification-control-hover);
}

.toast__action:focus-visible,
.toast__close:focus-visible {
  background: var(--notification-control-hover);
  color: var(--meowv-os-accent);
}

.toast__action:active,
.toast__close:active {
  scale: 0.94;
}

.toast__action {
  flex: none;
  max-inline-size: 45%;
  min-height: 28px;
  border-radius: var(--radius-pill);
  padding: var(--space-1) var(--space-3);
  font-size: var(--text-caption-size);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.toast__close {
  position: absolute;
  top: -6px;
  left: -6px;
  z-index: 1;
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  padding: 0;
  background: var(--notification-opaque);
  box-shadow: 0 2px 6px rgb(18 26 42 / 14%);
  opacity: 0;
  scale: 0.9;
  pointer-events: none;
  transition:
    opacity 140ms ease,
    scale 140ms ease,
    background-color var(--duration-fast) ease;
}

.toast:is(:hover, :focus-within) .toast__close {
  opacity: 1;
  scale: 1;
  pointer-events: auto;
}

.toast .toast__close:active {
  scale: 0.94;
}

@media (pointer: coarse) {
  .toast__action {
    min-height: var(--control-size-touch);
  }

  .toast__close::after {
    position: absolute;
    inset: -11px;
    content: '';
  }
}

@media (any-hover: none) {
  .toast__close {
    opacity: 1;
    scale: 1;
    pointer-events: auto;
  }
}

.toast-enter-active {
  transition:
    transform var(--duration-panel) var(--system-overlay-ease),
    opacity var(--duration-normal) ease-out;
}

.toast-leave-active {
  position: absolute;
  inset-inline-end: 0;
  pointer-events: none;
  transition:
    transform var(--duration-panel) cubic-bezier(0.4, 0, 1, 1),
    opacity var(--duration-normal) ease-in;
}

.toast-enter-from {
  opacity: 0;
  transform: translate(32px, -32px) scale(0.98);
}

.toast-leave-to {
  opacity: 0;
  transform: translate(24px, -24px) scale(0.98);
}

.toast-move {
  transition: transform 300ms var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
  .toast-enter-active,
  .toast-leave-active,
  .toast-move,
  .toast__action,
  .toast__close {
    transition: none;
  }

  .toast-enter-from,
  .toast-leave-to {
    transform: none;
  }

  .toast__close,
  .toast__close:active,
  .toast__action:active {
    scale: 1;
  }
}

@media (forced-colors: active) {
  .toast__action,
  .toast__close {
    border-color: ButtonText;
    background: ButtonFace;
    color: ButtonText;
  }
}
</style>

<script setup lang="ts">
import { overlaysLocked } from '@/shared/composables/useToast';
import { nextTick, ref, useTemplateRef, watch, type CSSProperties } from 'vue';

const props = defineProps<{
  open: boolean;
  anchor: HTMLElement;
  id: string;
  label: string;
  focusPanel: boolean;
  width?: string;
  escapeClears?: boolean;
}>();
const emit = defineEmits<{ close: [restoreFocus: boolean] }>();
watch(
  overlaysLocked,
  (locked) => {
    if (locked && props.open) emit('close', false);
  },
  { flush: 'sync' },
);
const panel = useTemplateRef('panel');
const host = props.anchor.closest<HTMLElement>('[data-window-host]') ?? document.body;
const frame = props.anchor.closest<HTMLElement>('[data-window-frame]');
const position = ref<CSSProperties>({ opacity: 0 });
const gap = 6;
const edge = 8;

function place(): void {
  const popup = panel.value;
  if (!popup) return;
  if (frame?.closest('[inert], [aria-hidden="true"], [data-window-minimized]')) {
    emit('close', false);
    return;
  }
  const anchor = props.anchor.getBoundingClientRect();
  const height = document.documentElement.clientHeight || innerHeight;
  const width = document.documentElement.clientWidth || innerWidth;
  const below = height - anchor.bottom - gap - edge;
  const above = anchor.top - gap - edge;
  const naturalHeight = popup.scrollHeight + popup.offsetHeight - popup.clientHeight;
  const upward = below < naturalHeight && above > below;
  const zIndex = frame ? Number(frame.style.zIndex) + 1 : 1000;
  position.value = {
    left: `${Math.max(edge, Math.min(anchor.left, width - popup.offsetWidth - edge))}px`,
    ...(upward
      ? { bottom: `${height - anchor.top + gap}px` }
      : { top: `${anchor.bottom + gap}px` }),
    maxHeight: `${Math.max(0, upward ? above : below)}px`,
    zIndex,
  };
}

function inside(target: EventTarget | null): boolean {
  return (
    target instanceof Node && (props.anchor.contains(target) || !!panel.value?.contains(target))
  );
}

function closeOutside(event: Event): void {
  if (!inside(event.target)) emit('close', false);
}

function onKeydown(event: KeyboardEvent): void {
  if (props.escapeClears || event.key !== 'Escape' || event.defaultPrevented || event.isComposing)
    return;
  event.preventDefault();
  event.stopPropagation();
  emit('close', !!panel.value?.contains(document.activeElement));
}

function onScroll(event: Event): void {
  if (!panel.value?.contains(event.target as Node)) place();
}

watch(
  panel,
  (element, _, onCleanup) => {
    if (!element) return;
    place();
    let sizeObserver: ResizeObserver | undefined;
    let frameObserver: MutationObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      sizeObserver = new ResizeObserver(place);
      sizeObserver.observe(element);
      sizeObserver.observe(props.anchor);
      if (element.firstElementChild) sizeObserver.observe(element.firstElementChild);
    }
    if (frame) {
      frameObserver = new MutationObserver(place);
      frameObserver.observe(frame, {
        attributes: true,
        attributeFilter: ['style', 'inert', 'aria-hidden', 'data-window-minimized'],
      });
    }
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', onKeydown, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    if (props.focusPanel) {
      void nextTick(() => {
        if (panel.value !== element || !props.open) return;
        (element.querySelector<HTMLElement>('[data-picker-focus]') ?? element).focus({
          preventScroll: true,
        });
      });
    }

    onCleanup(() => {
      sizeObserver?.disconnect();
      frameObserver?.disconnect();
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', onKeydown, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    });
  },
  { flush: 'post' },
);
</script>

<template>
  <Teleport :to="host">
    <Transition name="picker-popover">
      <div
        v-if="open"
        :id="id"
        ref="panel"
        class="context-menu-glass picker-popover meowv-os-scrollbar"
        :style="{ ...position, width: props.width }"
        role="dialog"
        :aria-label="label"
        tabindex="-1"
        @contextmenu.stop
      >
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.picker-popover {
  position: fixed;
  width: min(288px, calc(100vw - 16px));
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding: 10px;
  border-radius: 16px;
  pointer-events: auto;
}

@media (prefers-reduced-motion: no-preference) {
  .picker-popover-enter-active {
    transition: opacity 150ms var(--ease-out);
  }

  .picker-popover-leave-active {
    transition: opacity 110ms var(--ease-out);
    pointer-events: none;
  }

  .picker-popover-enter-from,
  .picker-popover-leave-to {
    opacity: 0;
  }
}
</style>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { usePopupDrag } from '@/shared/composables/usePopupDrag';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import ContextMenuItems from './ContextMenuItems.vue';
import type { MenuEntry } from './contextMenu';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    /** 指针或视口坐标；`placement: 'left-start'` 时由 anchor 推导，可省略。 */
    x?: number;
    y?: number;
    entries: readonly MenuEntry[];
    returnTarget?: HTMLElement;
    /** 命令菜单可按退层、外点或执行分别决定归焦。 */
    restoreFocus?: boolean;
    layer?: number;
    ownerActive?: () => boolean;
    anchor?: HTMLElement;
    /** 默认按视口边界自动收敛；`left-start` 固定贴 anchor 左下方，不左右翻转。 */
    placement?: 'auto' | 'left-start';
    /** `left-start` 下相对 anchor 底边的额外间距。 */
    offset?: number;
    draggable?: boolean;
    upward?: boolean;
    minWidth?: number;
    density?: 'default' | 'compact';
  }>(),
  {
    placement: 'auto',
    offset: 6,
    draggable: true,
    restoreFocus: true,
  },
);
const emit = defineEmits<{
  select: [id: string];
  close: [];
  dismiss: [reason: 'outside' | 'escape' | 'tab'];
}>();

const menuRef = ref<HTMLElement | null>(null);
const submenuRef = ref<HTMLElement | null>(null);
const parentEntry = ref<MenuEntry>();
const position = ref({ left: props.x ?? 0, top: props.y ?? 0 });
const submenuPosition = ref<{ left: number; top: number }>();
const itemRefs = new Map<string, HTMLElement>();
let returnFocus: HTMLElement | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | undefined;
let sizeObserver: ResizeObserver | undefined;
let anchorObserver: ResizeObserver | undefined;
const PAD = 8;
const HOVER_TOLERANCE_MS = 180;

const { onPointerDown } = usePopupDrag({
  handle: menuRef,
  getRect: () => ({
    x: position.value.left,
    y: position.value.top,
    width: menuRef.value?.offsetWidth ?? 0,
    height: menuRef.value?.offsetHeight ?? 0,
  }),
  setRect: (rect) => {
    position.value = { left: rect.x, top: rect.y };
  },
  disabled: () => !props.draggable,
  ignoreSelector: 'button, input, [data-no-drag]',
});

function clamp(value: number, length: number, available: number): number {
  return Math.max(PAD, Math.min(value, available - length - PAD));
}

function positionMain(): void {
  const element = menuRef.value;
  if (!element) return;

  if (props.placement === 'left-start') {
    const rect = props.anchor?.getBoundingClientRect();
    if (!rect) return;
    // 只按触发元素对齐，不做左右翻转；仅在视口过窄时保证菜单仍完整可见。
    const maxLeft = Math.max(0, innerWidth - element.offsetWidth);
    const maxTop = Math.max(0, innerHeight - element.offsetHeight);
    position.value = {
      left: Math.max(0, Math.min(rect.left, maxLeft)),
      top: Math.max(0, Math.min(rect.bottom + (props.offset ?? 6), maxTop)),
    };
    return;
  }

  const x = props.x ?? PAD;
  const y = props.upward ? (props.y ?? PAD) - element.offsetHeight - PAD : (props.y ?? PAD);
  position.value = {
    left: clamp(x, element.offsetWidth, innerWidth),
    top: clamp(y, element.offsetHeight, innerHeight),
  };
}

function positionSubmenu(): void {
  const anchor = parentEntry.value && itemRefs.get(parentEntry.value.id);
  const panel = submenuRef.value;
  const main = menuRef.value?.getBoundingClientRect();
  if (!anchor || !panel || !main) return;
  const x = main.right - 1;
  submenuPosition.value = {
    left: clamp(
      x + panel.offsetWidth < innerWidth - PAD ? x : main.left - panel.offsetWidth + 1,
      panel.offsetWidth,
      innerWidth,
    ),
    top: clamp(anchor.getBoundingClientRect().top, panel.offsetHeight, innerHeight),
  };
}

function remember(id: string, element: Element | null): void {
  if (element instanceof HTMLElement) itemRefs.set(id, element);
  else itemRefs.delete(id);
}

function keepOpen(): void {
  clearTimeout(hoverTimer);
}

function leaveSubmenu(focusParent = false): void {
  const id = parentEntry.value?.id;
  parentEntry.value = undefined;
  submenuPosition.value = undefined;
  if (id && focusParent) itemRefs.get(id)?.focus({ preventScroll: true });
}

function scheduleClose(): void {
  keepOpen();
  if (parentEntry.value) hoverTimer = setTimeout(leaveSubmenu, HOVER_TOLERANCE_MS);
}

function focusEntry(entries: readonly MenuEntry[], fallback?: HTMLElement | null): void {
  const first = entries.flatMap((entry) => entry.grid ?? [entry]).find((entry) => !entry.disabled);
  const target = (first && itemRefs.get(first.id)) || fallback;
  target?.focus({ preventScroll: true });
}

function openSubmenu(entry: MenuEntry, keyboard: boolean): void {
  keepOpen();
  if (entry.disabled || !entry.children?.length) return;
  if (parentEntry.value?.id !== entry.id) {
    submenuPosition.value = undefined;
    parentEntry.value = entry;
  }
  void nextTick(() => {
    positionSubmenu();
    if (keyboard && entry.children) focusEntry(entry.children);
  });
}

function choose(entry: MenuEntry): void {
  if (entry.children?.length) openSubmenu(entry, true);
  else emit('select', entry.id);
}

function isInside(node: Node | null): boolean {
  return !!node && (!!menuRef.value?.contains(node) || !!submenuRef.value?.contains(node));
}

function dismiss(reason: 'outside' | 'escape' | 'tab'): void {
  emit('dismiss', reason);
  emit('close');
}

function onDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as Node;
  if (!isInside(target) && !props.anchor?.contains(target)) {
    // 点到另一个窗口时不能把焦点拖回菜单的原窗口。
    if (props.ownerActive) returnFocus = null;
    dismiss('outside');
  }
}

function onKeydown(event: KeyboardEvent): void {
  const current = document.activeElement as HTMLElement;
  if (!isInside(current) || event.defaultPrevented || event.isComposing || event.keyCode === 229)
    return;
  const inSubmenu = submenuRef.value?.contains(current);
  if (isPopupEscape(event) || (event.key === 'ArrowLeft' && inSubmenu)) {
    event.preventDefault();
    if (inSubmenu) leaveSubmenu(true);
    else dismiss('escape');
    return;
  }
  const entries = inSubmenu ? (parentEntry.value?.children ?? []) : props.entries;
  const grid = entries.find((entry) =>
    entry.grid?.some(({ id }) => itemRefs.get(id) === current),
  )?.grid;
  if (grid) {
    const index = grid.findIndex(({ id }) => itemRefs.get(id) === current);
    const shifts: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -3,
      ArrowDown: 3,
    };
    const shift = shifts[event.key];
    if (shift !== undefined) {
      const next = index + shift;
      const horizontal = Math.abs(shift) === 1;
      const option = grid[next];
      if (horizontal || option) {
        event.preventDefault();
        if (
          option &&
          !option.disabled &&
          (!horizontal || Math.floor(index / 3) === Math.floor(next / 3))
        ) {
          itemRefs.get(option.id)?.focus();
        }
        return;
      }
    }
  }
  if (event.key === 'ArrowRight' && !inSubmenu) {
    const selected = entries.find((entry) => itemRefs.get(entry.id) === current);
    if (selected?.children?.length) {
      event.preventDefault();
      openSubmenu(selected, true);
    }
    return;
  }
  if (event.key === 'Tab') {
    dismiss('tab');
    return;
  }
  const enabled = entries
    .flatMap((entry) => entry.grid ?? [entry])
    .filter((entry) => !entry.disabled)
    .flatMap((entry) => {
      const element = itemRefs.get(entry.id);
      return element ? [element] : [];
    });
  if (!enabled.length) return;
  const gridEdge =
    event.key === 'ArrowUp' ? grid?.[0] : event.key === 'ArrowDown' ? grid?.at(-1) : undefined;
  const index = enabled.indexOf(gridEdge ? (itemRefs.get(gridEdge.id) ?? current) : current);
  let next: number | undefined;
  if (event.key === 'ArrowDown') next = (index + 1) % enabled.length;
  if (event.key === 'ArrowUp')
    next = index < 0 ? enabled.length - 1 : (index - 1 + enabled.length) % enabled.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = enabled.length - 1;
  if (next !== undefined) {
    event.preventDefault();
    if (!inSubmenu) leaveSubmenu();
    enabled[next]?.focus();
  }
}

function resize(): void {
  positionMain();
  positionSubmenu();
}

function observeAnchor(): void {
  anchorObserver?.disconnect();
  if (props.placement !== 'left-start' || !props.anchor || typeof ResizeObserver === 'undefined')
    return;
  anchorObserver = new ResizeObserver(positionMain);
  anchorObserver.observe(props.anchor);
}

watch(() => [props.x, props.y], positionMain);
watch(
  () => [props.anchor, props.placement, props.offset],
  () => {
    observeAnchor();
    positionMain();
  },
);
watch(position, positionSubmenu);
onMounted(() => {
  returnFocus =
    props.returnTarget ??
    (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  positionMain();
  if (typeof ResizeObserver !== 'undefined' && menuRef.value) {
    sizeObserver = new ResizeObserver(positionMain);
    sizeObserver.observe(menuRef.value);
  }
  observeAnchor();
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', resize, true);
  focusEntry(props.entries, menuRef.value);
});
onBeforeUnmount(() => {
  sizeObserver?.disconnect();
  anchorObserver?.disconnect();
  keepOpen();
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', resize);
  window.removeEventListener('scroll', resize, true);
  if (
    props.restoreFocus &&
    returnFocus?.isConnected &&
    !returnFocus.closest('[inert]') &&
    (props.ownerActive?.() ?? true)
  ) {
    restorePopupFocus(returnFocus);
  }
});
</script>

<template>
  <div
    ref="menuRef"
    v-bind="$attrs"
    class="pointer-events-auto context-menu-glass desktop-glass-light animate-scaleIn fixed z-[210] max-h-[70vh] overflow-y-auto no-scrollbar"
    :class="density === 'compact' ? 'context-menu-compact p-1' : 'py-1.5'"
    :style="{
      left: `${position.left}px`,
      top: `${position.top}px`,
      minWidth: `${minWidth ?? 190}px`,
      zIndex: layer,
    }"
    role="menu"
    tabindex="-1"
    data-popup-drag-handle
    @pointerdown="onPointerDown"
    @pointerleave="scheduleClose"
    @scroll.passive="positionSubmenu"
  >
    <ContextMenuItems
      :entries="entries"
      :remember="remember"
      :expanded="parentEntry?.id"
      :compact="density === 'compact'"
      @select="choose"
      @hover="(entry) => (entry.children?.length ? openSubmenu(entry, false) : scheduleClose())"
    />
  </div>
  <div
    v-if="parentEntry?.children"
    ref="submenuRef"
    class="pointer-events-auto context-menu-glass desktop-glass-light fixed z-[211] max-h-[70vh] min-w-[160px] overflow-y-auto no-scrollbar"
    :class="density === 'compact' ? 'context-menu-compact p-1' : 'py-1.5'"
    :style="
      submenuPosition
        ? { left: `${submenuPosition.left}px`, top: `${submenuPosition.top}px`, zIndex: layer }
        : { visibility: 'hidden' }
    "
    :aria-label="parentEntry.label"
    role="menu"
    data-context-submenu
    @pointerenter="keepOpen"
    @pointerleave="scheduleClose"
  >
    <ContextMenuItems
      :entries="parentEntry.children"
      :remember="remember"
      :compact="density === 'compact'"
      @select="choose"
    />
  </div>
</template>

<style scoped>
.context-menu-compact {
  border-radius: var(--radius-control);
}
</style>

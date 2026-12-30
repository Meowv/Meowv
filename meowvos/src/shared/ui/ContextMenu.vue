<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
  action: [id: string];
  close: [];
  dismiss: [reason: 'outside' | 'escape' | 'tab'];
}>();

const menuRef = ref<HTMLElement | null>(null);
const submenuRef = ref<HTMLElement | null>(null);
const submenuList = ref<HTMLElement | null>(null);
const parentId = ref<string>();
const parentEntry = computed(() =>
  props.entries.find((entry) => entry.id === parentId.value && !entry.disabled),
);
const submenuRows = computed(
  () => parentEntry.value?.children?.filter((entry) => !entry.footer) ?? [],
);
const submenuFooter = computed(
  () => parentEntry.value?.children?.filter((entry) => entry.footer) ?? [],
);
function focusMenuElement(element?: HTMLElement | null) {
  restorePopupFocus(element);
  const viewport = submenuList.value;
  if (!element || !viewport?.contains(element)) return;
  const item = element.getBoundingClientRect();
  const clip = viewport.getBoundingClientRect();
  if (item.top < clip.top) viewport.scrollTop += item.top - clip.top;
  else if (item.bottom > clip.bottom) viewport.scrollTop += item.bottom - clip.bottom;
}
function focusItem(id?: string) {
  const element = id && itemRefs.get(id);
  if (element) focusMenuElement(element);
  else focusEntry(props.entries, menuRef.value);
}
function focusLayer(): 'main' | 'submenu' | undefined {
  const element = document.activeElement;
  if (submenuRef.value?.contains(element)) return 'submenu';
  if (menuRef.value?.contains(element)) return 'main';
}
defineExpose({ focusItem, focusLayer });
const position = ref({ left: props.x ?? 0, top: props.y ?? 0 });
const submenuPosition = ref<{ left: number; top: number }>();
const itemRefs = new Map<string, HTMLElement>();
let returnFocus: HTMLElement | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | undefined;
let keyboardParent: string | undefined;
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

const viewportWidth = ref(window.innerWidth);
function positionMain(): void {
  const element = menuRef.value;
  if (!element) return;

  viewportWidth.value = innerWidth;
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
  const fitsRight = x + panel.offsetWidth <= innerWidth - PAD;
  const fitsLeft = main.left - panel.offsetWidth >= PAD;
  const rect = anchor.getBoundingClientRect();
  const next = {
    left: clamp(
      fitsRight ? x : fitsLeft ? main.left - panel.offsetWidth + 1 : main.left,
      panel.offsetWidth,
      innerWidth,
    ),
    top: clamp(fitsRight || fitsLeft ? rect.top : rect.bottom - 1, panel.offsetHeight, innerHeight),
  };
  if (next.left !== submenuPosition.value?.left || next.top !== submenuPosition.value?.top)
    submenuPosition.value = next;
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
  parentId.value = undefined;
  keyboardParent = undefined;
  submenuPosition.value = undefined;
  if (id && focusParent) itemRefs.get(id)?.focus({ preventScroll: true });
}

function scheduleClose(): void {
  keepOpen();
  if (!parentEntry.value || keyboardParent === parentId.value || focusLayer() === 'submenu') return;
  hoverTimer = setTimeout(() => {
    if (focusLayer() !== 'submenu') leaveSubmenu();
  }, HOVER_TOLERANCE_MS);
}

function focusEntry(entries: readonly MenuEntry[], fallback?: HTMLElement | null): void {
  const first = entries.flatMap((entry) => entry.grid ?? [entry]).find((entry) => !entry.disabled);
  const remembered = first && itemRefs.get(first.id);
  const target =
    remembered && remembered.isConnected && (!fallback || fallback.contains(remembered))
      ? remembered
      : (fallback?.querySelector<HTMLElement>('button:not([disabled])') ?? fallback);
  focusMenuElement(target);
}

function openSubmenu(entry: MenuEntry, keyboard: boolean): void {
  keepOpen();
  if (entry.disabled || !entry.children?.length) return;
  if (keyboard) keyboardParent = entry.id;
  else if (keyboardParent && keyboardParent !== entry.id) return;
  if (parentEntry.value?.id !== entry.id) {
    submenuPosition.value = undefined;
    parentId.value = entry.id;
  }
  void nextTick(() => {
    positionSubmenu();
    if (!keyboard) return;
    // 键盘不由鼠标位置决定；若定位尚未绘制，再用下一帧进入子层。
    const enter = () => {
      if (parentId.value !== entry.id || !parentEntry.value?.children) return;
      keepOpen();
      focusEntry([...submenuRows.value, ...submenuFooter.value], submenuRef.value);
    };
    enter();
    if (focusLayer() !== 'submenu') requestAnimationFrame(enter);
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
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    return;
  }
  const inSubmenu = submenuRef.value?.contains(current);
  const entries = inSubmenu ? [...submenuRows.value, ...submenuFooter.value] : props.entries;
  const actionOwner = entries.find(
    (entry) => entry.sideAction && itemRefs.get(entry.sideAction.id) === current,
  );
  const row = entries.find((entry) => itemRefs.get(entry.id) === current);
  if (inSubmenu && event.key === 'ArrowLeft' && actionOwner) {
    event.preventDefault();
    focusItem(actionOwner.id);
    return;
  }
  if (isPopupEscape(event) || (event.key === 'ArrowLeft' && inSubmenu)) {
    event.preventDefault();
    if (inSubmenu) leaveSubmenu(true);
    else dismiss('escape');
    return;
  }
  if (event.key === 'ArrowRight' && row?.sideAction) {
    event.preventDefault();
    focusItem(row.sideAction.id);
    return;
  }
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
  const from = gridEdge
    ? itemRefs.get(gridEdge.id)
    : actionOwner
      ? itemRefs.get(actionOwner.id)
      : current;
  const index = from ? enabled.indexOf(from) : -1;
  let next: number | undefined;
  if (event.key === 'ArrowDown') next = (index + 1) % enabled.length;
  if (event.key === 'ArrowUp')
    next = index < 0 ? enabled.length - 1 : (index - 1 + enabled.length) % enabled.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = enabled.length - 1;
  if (next !== undefined) {
    event.preventDefault();
    if (!inSubmenu) leaveSubmenu();
    focusMenuElement(enabled[next]);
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
watch(parentEntry, (entry, previous) => {
  if (!entry?.children?.length && previous) {
    const focused = focusLayer() === 'submenu';
    leaveSubmenu();
    if (focused) void nextTick(() => focusItem());
  } else if (entry) void nextTick(positionSubmenu);
});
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
    class="pointer-events-auto context-menu-glass liquid-lite desktop-glass-light animate-scaleIn fixed z-[210] max-h-[70vh] overflow-y-auto no-scrollbar"
    :class="density === 'compact' ? 'context-menu-compact p-1' : 'py-1.5'"
    :style="{
      left: `${position.left}px`,
      top: `${position.top}px`,
      minWidth: `${Math.min(minWidth ?? 190, Math.max(0, viewportWidth - 2 * PAD))}px`,
      maxWidth: `calc(100vw - ${2 * PAD}px)`,
      zIndex: layer,
    }"
    role="menu"
    tabindex="-1"
    data-popup-drag-handle
    @pointerdown="onPointerDown"
    @pointerleave="(event) => event.pointerType !== 'touch' && scheduleClose()"
    @scroll.passive="positionSubmenu"
  >
    <ContextMenuItems
      :entries="entries"
      :remember="remember"
      :expanded="parentEntry?.id"
      :compact="density === 'compact'"
      @select="choose"
      @action="emit('action', $event)"
      @hover="(entry) => (entry.children?.length ? openSubmenu(entry, false) : scheduleClose())"
    />
  </div>
  <div
    v-if="parentEntry?.children"
    ref="submenuRef"
    class="pointer-events-auto context-menu-glass liquid-lite desktop-glass-light fixed z-[211] max-h-[70vh] min-w-[160px] max-w-[min(24rem,calc(100vw-16px))] overflow-y-auto no-scrollbar"
    :class="[
      density === 'compact' ? 'context-menu-compact p-1' : 'py-1.5',
      submenuFooter.length && 'context-submenu-has-footer',
    ]"
    :style="
      submenuPosition
        ? { left: `${submenuPosition.left}px`, top: `${submenuPosition.top}px`, zIndex: layer }
        : { opacity: 0, pointerEvents: 'none' }
    "
    :aria-label="parentEntry.label"
    role="menu"
    data-context-submenu
    :data-window-command-menu="$attrs['data-window-command-menu']"
    :data-system-popover="$attrs['data-system-popover']"
    @pointerenter="keepOpen"
    @pointerleave="(event) => event.pointerType !== 'touch' && scheduleClose()"
  >
    <template v-if="submenuFooter.length">
      <div
        ref="submenuList"
        class="context-submenu-list"
        role="presentation"
        data-context-submenu-list
      >
        <ContextMenuItems
          :entries="submenuRows"
          :remember="remember"
          :compact="density === 'compact'"
          @select="choose"
          @action="emit('action', $event)"
        />
      </div>
      <div class="context-submenu-footer" role="presentation" data-context-submenu-footer>
        <ContextMenuItems
          :entries="submenuFooter"
          :remember="remember"
          :compact="density === 'compact'"
          @select="choose"
          @action="emit('action', $event)"
        />
      </div>
    </template>
    <ContextMenuItems
      v-else
      :entries="submenuRows"
      :remember="remember"
      :compact="density === 'compact'"
      @select="choose"
      @action="emit('action', $event)"
    />
  </div>
</template>

<style scoped>
.context-submenu-has-footer {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  max-height: min(70dvh, calc(100dvh - 16px - env(safe-area-inset-bottom, 0px)));
}
.context-submenu-list {
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
  touch-action: pan-y;
}
.context-submenu-footer {
  flex: none;
  border-top: 1px solid var(--meowv-os-divider);
  padding-top: 3px;
  margin-top: 3px;
}
.context-menu-compact {
  border-radius: var(--radius-control);
}
</style>

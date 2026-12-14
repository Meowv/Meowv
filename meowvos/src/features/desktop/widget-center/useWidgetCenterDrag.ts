import { nextTick, onBeforeUnmount, shallowRef, type Ref } from 'vue';
import { DESKTOP_LIMITS, WIDGET_SIZE_MAP, type DesktopPosition } from '@/domain/desktop';
import type { WidgetSelection } from '@/features/widgets';
import { FlipManager, toFlipRect } from '../engine/flipAnimation';
import { getWidgetPixelSize, samePosition, type GridMetrics } from '../engine/gridMetrics';
import type { ReflowResult } from '../engine/reflowEngine';
import { CENTER_COLUMNS, planCenterPlacement, type CenterWidget } from './widgetCenterLayout';
import type { useWidgetCenterStore } from './widgetCenterStore';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EDGE = 48;

interface Point {
  x: number;
  y: number;
}
interface Grab {
  item: CenterWidget;
  selection?: WidgetSelection;
  pointer: number;
  origin: Point;
  offset: Point;
  trigger: HTMLElement;
}

export function useWidgetCenterDrag(
  grid: Ref<HTMLElement | null>,
  scroll: Ref<HTMLElement | null>,
  metrics: Readonly<Ref<GridMetrics>>,
  store: ReturnType<typeof useWidgetCenterStore>,
  add: (selection: WidgetSelection, position: DesktopPosition) => string | undefined,
) {
  let pending: Grab | undefined;
  const active = shallowRef<Grab>();
  const ghost = shallowRef<{
    item: CenterWidget;
    x: number;
    y: number;
    status: 'dragging' | 'valid' | 'invalid';
  }>();
  const preview = shallowRef<Extract<ReflowResult, { valid: true }>>();
  let frame = 0;
  let point: Point | undefined;
  let lastTarget: DesktopPosition | undefined;
  let lastSlots: typeof store.slots | undefined;
  let suppressClick = false;
  let ghostGeneration = 0;
  let ghostAnimation: Animation | undefined;
  const flip = new FlipManager({ durationMs: 220, easing: EASE });

  function animate(update: () => void, exclude?: string) {
    const elements = [...(grid.value?.querySelectorAll<HTMLElement>('[data-center-tile]') ?? [])];
    flip.snapshot(
      elements.map((element) => [
        element.dataset.centerTile!,
        toFlipRect(element.getBoundingClientRect()),
      ]),
      exclude ? new Set([exclude]) : undefined,
    );
    update();
    void nextTick(() => {
      flip.play(
        (id) =>
          grid.value?.querySelector<HTMLElement>(`[data-center-tile="${CSS.escape(id)}"]`) ?? null,
      );
    });
  }

  function targetAt(grab: Grab, { x, y }: Point): DesktopPosition | undefined {
    const area = scroll.value?.getBoundingClientRect();
    const bounds = grid.value?.getBoundingClientRect();
    if (!area || !bounds || x < area.left || x >= area.right || y < area.top || y >= area.bottom)
      return;
    const { columnWidth, rowHeight, gap } = metrics.value;
    const { cols } = WIDGET_SIZE_MAP[grab.item.widgetSize];
    return {
      col: Math.max(
        0,
        Math.min(
          CENTER_COLUMNS - cols,
          Math.round((x - grab.offset.x - bounds.left) / (columnWidth + gap)),
        ),
      ),
      row: Math.max(
        0,
        Math.min(
          DESKTOP_LIMITS.maxGridRow,
          Math.round((y - grab.offset.y - bounds.top) / (rowHeight + gap)),
        ),
      ),
    };
  }

  function update(grab: Grab, position: Point) {
    const target = targetAt(grab, position);
    if (
      !lastSlots ||
      lastSlots !== store.slots ||
      (target ? !samePosition(lastTarget, target) : lastTarget)
    ) {
      lastSlots = store.slots;
      lastTarget = target;
      const result = target && planCenterPlacement(store.slots, grab.item, target);
      const next = result && result.valid ? result : undefined;
      if (next || preview.value)
        animate(() => {
          preview.value = next;
        }, grab.item.id);
    }
    ghost.value = {
      item: grab.item,
      x: position.x - grab.offset.x,
      y: position.y - grab.offset.y,
      status: !target ? 'dragging' : preview.value ? 'valid' : 'invalid',
    };
  }

  function scrollFrame() {
    frame = 0;
    const grab = active.value;
    const area = scroll.value;
    if (!point || !grab || !area || !targetAt(grab, point)) return;
    const bounds = area.getBoundingClientRect();
    const edge = Math.min(EDGE, bounds.height / 3);
    const top = point.y - bounds.top;
    const bottom = bounds.bottom - point.y;
    const speed =
      top < edge ? -(1 - top / edge) * 15 : bottom < edge ? (1 - bottom / edge) * 15 : 0;
    if (!speed) return;
    const previous = area.scrollTop;
    area.scrollTop += speed;
    if (area.scrollTop === previous) return;
    update(grab, point);
    frame = requestAnimationFrame(scrollFrame);
  }

  function onMove(event: PointerEvent) {
    const grab = pending;
    if (!grab || event.pointerId !== grab.pointer) return;
    point = { x: event.clientX, y: event.clientY };
    if (!active.value) {
      if (Math.hypot(point.x - grab.origin.x, point.y - grab.origin.y) < 5) return;
      active.value = grab;
      suppressClick = true;
      grab.trigger.setPointerCapture?.(grab.pointer);
    }
    if (event.cancelable) event.preventDefault();
    update(grab, point);
    if (!frame) frame = requestAnimationFrame(scrollFrame);
  }

  function detach() {
    const grab = pending;
    pending = undefined;
    if (grab?.trigger.hasPointerCapture?.(grab.pointer))
      grab.trigger.releasePointerCapture(grab.pointer);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', cancelPointer, true);
    window.removeEventListener('blur', cancel);
    cancelAnimationFrame(frame);
    frame = 0;
    point = undefined;
    lastSlots = lastTarget = undefined;
  }

  function settle(grab: Grab, committedId?: string) {
    const generation = ++ghostGeneration;
    void nextTick(() => {
      if (generation !== ghostGeneration) return;
      const tileId = committedId ?? grab.item.id;
      const tile =
        grid.value?.querySelector<HTMLElement>(`[data-center-tile="${CSS.escape(tileId)}"]`) ??
        grab.trigger;
      const visual = grid.value
        ?.closest('[data-widget-center-root]')
        ?.querySelector<HTMLElement>('[data-center-drag]');
      const target = tile.getBoundingClientRect();
      if (
        !ghost.value ||
        !visual?.animate ||
        !tile.isConnected ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        ghost.value = undefined;
        return;
      }
      const { x, y } = ghost.value;
      const size = getWidgetPixelSize(grab.item.widgetSize, metrics.value);
      ghostAnimation = visual.animate(
        [
          { transform: 'scale(1.03)', opacity: 1 },
          {
            transform: `translate(${target.left - x}px, ${target.top - y}px) scale(${target.width / size.width}, ${target.height / size.height})`,
            opacity: 0,
          },
        ],
        { duration: 200, easing: EASE },
      );
      const finish = () => {
        if (generation === ghostGeneration) ghost.value = undefined;
      };
      void ghostAnimation.finished.then(finish, finish);
    });
  }

  function finish(position?: DesktopPosition) {
    const grab = active.value;
    detach();
    if (!grab) return;
    let committedId: string | undefined;
    animate(() => {
      if (position) {
        if (grab.selection) committedId = add(grab.selection, position);
        else if (store.moveWidget(grab.item.id, position)) committedId = grab.item.id;
      }
      preview.value = undefined;
      active.value = undefined;
    }, grab.item.id);
    settle(grab, committedId);
  }

  function release(event: PointerEvent) {
    if (event.pointerId !== pending?.pointer) return;
    const grab = active.value;
    if (grab) update(grab, { x: event.clientX, y: event.clientY });
    finish(preview.value?.target);
  }

  function cancelPointer(event: PointerEvent) {
    if (event.pointerId === pending?.pointer) finish();
  }

  function cancel() {
    if (!pending) return false;
    finish();
    return true;
  }

  function start(item: CenterWidget, event: PointerEvent, selection?: WidgetSelection) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      pending ||
      !(event.currentTarget instanceof HTMLElement)
    )
      return;
    ghostGeneration++;
    ghostAnimation?.cancel();
    ghost.value = undefined;
    const trigger = event.currentTarget;
    const rect = trigger.getBoundingClientRect();
    const { width, height } = getWidgetPixelSize(item.widgetSize, metrics.value);
    pending = {
      item,
      selection,
      pointer: event.pointerId,
      trigger,
      origin: { x: event.clientX, y: event.clientY },
      offset: {
        x: ((event.clientX - rect.left) * width) / rect.width,
        y: ((event.clientY - rect.top) * height) / rect.height,
      },
    };
    window.addEventListener('pointermove', onMove, { capture: true, passive: false });
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', cancelPointer, true);
    window.addEventListener('blur', cancel);
  }

  function consumeClick(event: MouseEvent) {
    if (!event.detail || !suppressClick) return false;
    suppressClick = false;
    return true;
  }

  onBeforeUnmount(() => {
    detach();
    ghostGeneration++;
    ghostAnimation?.cancel();
    flip.clear();
  });

  return {
    active,
    ghost,
    preview,
    start,
    cancel,
    animate,
    consumeClick,
    resetClickSuppression: () => {
      suppressClick = false;
    },
  };
}

import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopItem, DesktopItemType, DesktopScrollDirection } from '@/domain/desktop';
import { APPS_APP_ID } from '@/domain/systemApps';
import { useDesktopDrag, type KeyboardDirection } from './useDesktopDrag';
import { PAGE_DROP_PREFIX } from '../engine/collisionEngine';

/**
 * composable 层指针/键盘拖拽事务的边界测试。
 *
 * 纯引擎（激活阈值、碰撞防抖、FLIP）各有单测。这里覆盖只有引入 DOM、rAF 和窗口事件后才存在的部分：
 *   - 与一批 pointermove 同 tick 到达的释放必须使用最终坐标，而非上一动画帧（快速拖拽 bug）；
 *   - 离开桌面根区域 / 悬停空白必须解析为无操作提交；
 *   - pointercancel、Esc、失焦不得提交，并需抑制随后的点击；
 *   - 减少动态效果时必须同步结束落位，不能留下冻结的残影；
 *   - 键盘导航必须能到达分页放置区与文件夹目标。
 */

interface Harness {
  wrapper: VueWrapper;
  root: HTMLElement;
  itemA: HTMLElement;
  itemB: HTMLElement;
  pageDrop: HTMLElement;
  dockTray: HTMLElement;
  dockSlotA: HTMLElement;
  dockSlotB: HTMLElement;
  handle: ReturnType<typeof useDesktopDrag>;
  commits: Array<{ kind: string; targetId?: string; pageIndex?: number }>;
  readonly finishes: number;
  previews: Array<string | null>;
  hit: { value: Element | null };
  reduced: { value: boolean };
}

const RECTS: Record<string, { left: number; top: number; width: number; height: number }> = {
  a: { left: 0, top: 0, width: 60, height: 60 },
  b: { left: 80, top: 0, width: 60, height: 60 },
  c: { left: 160, top: 0, width: 60, height: 60 },
  grid: { left: 0, top: 0, width: 600, height: 400 },
  page: { left: 0, top: 0, width: 600, height: 400 },
  'dock-tray': { left: 0, top: 600, width: 300, height: 60 },
  'dock-a': { left: 10, top: 600, width: 40, height: 40 },
  'dock-b': { left: 60, top: 600, width: 40, height: 40 },
};
let rects: typeof RECTS;

const ITEMS: Record<string, DesktopItem> = {
  a: { id: 'a', type: 'link', title: 'A' },
  b: { id: 'b', type: 'link', title: 'B' },
  folder: { id: 'folder', type: 'folder', title: 'Folder' },
};

let harness: Harness | undefined;

function makeItem(id: string, type: DesktopItemType = 'link'): DesktopItem {
  return { id, type, title: id };
}

function pointer(type: string, x: number, y: number, id = 1): PointerEvent {
  const event = new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerId', { configurable: true, value: id });
  Object.defineProperty(event, 'isPrimary', { configurable: true, value: true });
  Object.defineProperty(event, 'button', { configurable: true, value: 0 });
  Object.defineProperty(event, 'pointerType', { configurable: true, value: 'mouse' });
  return event;
}

function downOn(target: HTMLElement, x = 10, y = 10): PointerEvent {
  const event = pointer('pointerdown', x, y);
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

function dispatch(type: string, x: number, y: number, id = 1): void {
  window.dispatchEvent(pointer(type, x, y, id));
}

function open(
  overrides: Partial<Pick<Harness, 'reduced'>> & {
    types?: Record<string, DesktopItemType>;
    withThird?: boolean;
    folder?: boolean;
    dock?: boolean;
    dockSlotIds?: readonly string[];
    onPreview?: (id: string | null) => void;
    currentPage?: { value: number };
    pageEdge?: {
      step: { value: -1 | 0 | 1 };
      edges: Array<-1 | 1>;
      restores: number[];
      direction?: DesktopScrollDirection;
    };
  } = {},
): Harness {
  const hit = { value: null as Element | null };
  const reduced = overrides.reduced ?? { value: false };
  const commits: Harness['commits'] = [];
  const previews: Array<string | null> = [];
  let finishes = 0;
  let handle!: ReturnType<typeof useDesktopDrag>;
  const rootEl = ref<HTMLElement | null>(null);

  const wrapper = mount(
    defineComponent({
      setup() {
        handle = useDesktopDrag({
          root: rootEl,
          lookupType: (id) =>
            overrides.types?.[id] ?? ITEMS[id]?.type ?? (id.startsWith('app-') ? 'app' : null),
          lookupItem: (id) => ITEMS[id] ?? makeItem(id),
          pageIndex: () => overrides.currentPage?.value ?? 0,
          totalPages: () => 2,
          direction: overrides.pageEdge?.direction
            ? () => overrides.pageEdge!.direction!
            : undefined,
          pageEdgeStep: overrides.pageEdge ? () => overrides.pageEdge!.step.value : undefined,
          onPageEdge: overrides.pageEdge
            ? (step) => {
                overrides.pageEdge!.edges.push(step);
              }
            : undefined,
          onPageRestore: overrides.pageEdge
            ? (page) => {
                overrides.pageEdge!.restores.push(page);
              }
            : undefined,
          onPreview: (_subject, targetId) => {
            previews.push(targetId);
            overrides.onPreview?.(targetId);
          },
          onFinish: () => {
            finishes += 1;
          },
          onCommit: (_subject, target) => {
            commits.push(target as Harness['commits'][number]);
          },
          dockEnabled: () => !!overrides.dock,
          dockSlotIds: overrides.dockSlotIds ? () => overrides.dockSlotIds! : undefined,
        });
        const tiles = () =>
          h('div', { 'data-drag-grid': '' }, [
            h('div', { 'data-item-id': 'a' }),
            h('div', { 'data-item-id': 'b' }),
            overrides.withThird ? h('div', { 'data-item-id': 'c' }) : null,
          ]);
        return () =>
          h('div', { ref: rootEl, 'data-desktop-root': '' }, [
            h('div', { 'data-page-drop': '0' }, overrides.folder ? [] : [tiles()]),
            h('div', { 'data-page-drop': '1' }, [h('div', { 'data-item-id': 'offscreen' })]),
            overrides.folder
              ? h('div', { 'data-folder-dropout': 'current' }, [
                  h('div', { 'data-folder-panel': '' }, [tiles()]),
                ])
              : null,
            overrides.folder ? h('div', { 'data-folder-dropout': 'other' }) : null,
            overrides.dock
              ? h('div', { 'data-dock-tray': '' }, [
                  h('button', { 'data-dock-item': 'a', 'data-dock-pinned': '' }),
                  h('button', { 'data-dock-item': 'b', 'data-dock-pinned': '' }),
                ])
              : null,
            h('div', { 'data-page-target': '1' }),
            // 真实外壳只在拖拽时渲染它；测试中保持挂载，以便断言落位生命周期
            // （残影保持 DROP_SETTLE_MS 后释放）。
            h(
              'div',
              {
                ref: (el: unknown) => {
                  if (el) handle.bindPreviewElement(el);
                },
                'data-drag-preview': '',
              },
              [h('div')],
            ),
          ]);
      },
    }),
    { attachTo: document.body },
  );

  const root = wrapper.element as HTMLElement;
  const itemA = root.querySelector<HTMLElement>('[data-item-id="a"]')!;
  const itemB = root.querySelector<HTMLElement>('[data-item-id="b"]')!;
  // jsdom 中所有元素的 `offsetParent` 都是 null，键盘邻居搜索会找不到候选。
  // 给两个磁贴一个父元素，才能覆盖回退到分页的路径。
  Object.defineProperty(itemA, 'offsetParent', { configurable: true, value: root });
  Object.defineProperty(itemB, 'offsetParent', { configurable: true, value: root });
  const result: Harness = {
    wrapper,
    root,
    itemA,
    itemB,
    pageDrop: root.querySelector<HTMLElement>('[data-page-drop]')!,
    dockTray: root.querySelector<HTMLElement>('[data-dock-tray]')!,
    dockSlotA: root.querySelector<HTMLElement>('[data-dock-item="a"]')!,
    dockSlotB: root.querySelector<HTMLElement>('[data-dock-item="b"]')!,
    handle,
    commits,
    get finishes() {
      return finishes;
    },
    previews,
    hit,
    reduced,
  };
  return result;
}

beforeEach(() => {
  harness = undefined;
  rects = structuredClone(RECTS);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const key =
      this.dataset.itemId ??
      (this.dataset.dockItem
        ? `dock-${this.dataset.dockItem}`
        : this.hasAttribute('data-dock-tray')
          ? 'dock-tray'
          : this.hasAttribute('data-drag-grid')
            ? 'grid'
            : 'page');
    const r = rects[key] ?? rects.a;
    return {
      ...r,
      right: r.left + r.width,
      bottom: r.top + r.height,
      x: r.left,
      y: r.top,
      toJSON: () => r,
    } as DOMRect;
  });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') && (harness?.reduced.value ?? false),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  harness?.wrapper.unmount();
  harness = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'elementFromPoint');
});

function useElementFromPoint(h: Harness): void {
  (
    document as Document & { elementFromPoint: (x: number, y: number) => Element | null }
  ).elementFromPoint = () => h.hit.value;
}

describe('pointer drag boundaries', () => {
  it('does not activate below the 8px threshold and never commits on a click', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 15, 10);
    dispatch('pointerup', 15, 10);
    expect(h.handle.isDragging.value).toBe(false);
    expect(h.commits).toHaveLength(0);
  });

  it('经过、移出并重新进入程序坞时持续上报插入位置', () => {
    vi.useFakeTimers();
    const h = open({ dock: true });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.dockSlotB;

    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 610);
    vi.advanceTimersToNextFrame();
    expect(h.previews.at(-1)).toBe('dock-insert:1');
    expect(h.handle.targetId.value).toBe('dock-insert:1');

    h.hit.value = h.root;
    dispatch('pointermove', 400, 610);
    vi.advanceTimersToNextFrame();
    expect(h.previews.at(-1)).toBeNull();
    expect(h.handle.targetId.value).toBeNull();

    h.hit.value = h.dockSlotA;
    dispatch('pointermove', 20, 610);
    vi.advanceTimersToNextFrame();
    expect(h.previews.at(-1)).toBe('dock-insert:0');
    expect(h.handle.targetId.value).toBe('dock-insert:0');

    dispatch('pointerup', 20, 610);
    expect(h.commits).toEqual([{ kind: 'pin-to-dock', index: 0 }]);
  });

  it('程序坞内重排时按原始顺序修正插入索引', () => {
    vi.useFakeTimers();
    const h = open({ dock: true, dockSlotIds: ['a', 'b', 'c'] });
    harness = h;
    useElementFromPoint(h);
    // 预览中的源项不再是有效槽位。
    h.dockSlotA.removeAttribute('data-dock-pinned');
    h.hit.value = h.dockSlotB;

    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'dock');
    dispatch('pointermove', 90, 610);
    vi.advanceTimersToNextFrame();
    expect(h.previews.at(-1)).toBe('dock-insert:2');

    dispatch('pointerup', 90, 610);
    expect(h.commits).toEqual([{ kind: 'pin-to-dock', index: 2 }]);
  });

  it('routes a launcher drag to the desktop shortcut action', () => {
    vi.useFakeTimers();
    const h = open({ dock: true });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;

    h.handle.onPointerDown(downOn(h.dockSlotA, 20, 615), makeItem(APPS_APP_ID, 'app'), 'dock');
    dispatch('pointermove', 140, 80);
    vi.advanceTimersToNextFrame();
    expect(h.handle.isDragging.value).toBe(true);
    dispatch('pointerup', 140, 80);
    expect(h.commits).toEqual([{ kind: 'dock-app-to-desktop', point: { x: 140, y: 80 } }]);
  });

  it('resolves the FINAL pointer sample even when a burst of moves beats the animation frame', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    // 悬停 B 是期望从释放点解析出的目标。
    h.hit.value = h.itemB;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    // 快速甩动：同一 tick 内多次移动后立即释放。待执行的 rAF 不得
    // 用过期坐标解析。
    for (let x = 40; x <= 100; x += 10) dispatch('pointermove', x, 10);
    dispatch('pointerup', 100, 10);
    expect(h.commits).toHaveLength(1);
    expect(h.commits[0].kind).toBe('reorder');
    expect(h.commits[0].targetId).toBe('b');
  });

  it('keeps the original slot after the pointer starts dragging on its own tile', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.itemA;
    h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'page');
    dispatch('pointermove', 22, 10);
    expect(h.handle.isDragging.value).toBe(true);
    dispatch('pointerup', 22, 10);
    expect(h.previews).toEqual([]);
    expect(h.commits).toEqual([{ kind: 'none' }]);
  });

  it.each([
    { type: 'link', kind: 'merge-folder' },
    { type: 'folder', kind: 'into-folder' },
  ] as const)(
    'keeps a $type still when approaching it, then arms a merge from a corner pickup',
    ({ type, kind }) => {
      vi.useFakeTimers();
      const h = open({ types: { b: type } });
      harness = h;
      useElementFromPoint(h);
      h.hit.value = h.pageDrop;
      h.handle.onPointerDown(downOn(h.itemA, 59, 1), ITEMS.a, 'page');

      dispatch('pointermove', 86, 30);
      vi.advanceTimersToNextFrame();
      expect(h.handle.targetId.value).toBe('b');
      vi.advanceTimersByTime(500);
      expect(h.handle.mergeTargetId.value).toBeNull();
      expect(h.previews).toEqual([]);

      dispatch('pointermove', 110, 30);
      vi.advanceTimersToNextFrame();
      vi.advanceTimersByTime(500);
      expect(h.handle.mergeTargetId.value).toBe('b');
      expect(h.previews).toEqual([]);

      dispatch('pointerup', 110, 30);
      expect(h.commits).toEqual([{ kind, targetId: 'b' }]);
    },
  );

  it('reorders a desktop link if released on another link before its merge timer', () => {
    vi.useFakeTimers();
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.itemB;
    h.handle.onPointerDown(downOn(h.itemA, 30, 30), ITEMS.a, 'page');
    dispatch('pointermove', 110, 30);
    vi.advanceTimersToNextFrame();
    expect(h.handle.mergeTargetId.value).toBeNull();
    dispatch('pointerup', 110, 30);
    expect(h.commits).toEqual([{ kind: 'reorder', targetId: 'b' }]);
  });

  it('returns a widget to the last pointed slot while throttling preview changes', () => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
      ],
    });
    const h = open({ withThird: true });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA), makeItem('a', 'widget'), 'page');
    dispatch('pointermove', 90, 10);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersByTime(150);
    dispatch('pointermove', 170, 10);
    vi.advanceTimersToNextFrame();
    dispatch('pointermove', 90, 10);
    vi.advanceTimersToNextFrame();
    expect(h.previews).toEqual(['b', 'c']);
    dispatch('pointerup', 90, 10);
    expect(h.commits).toEqual([{ kind: 'reorder', targetId: 'b' }]);
  });

  it.each([
    { releaseX: 90, kind: 'merge-folder', targetId: 'b' },
    { releaseX: 170, kind: 'reorder', targetId: 'c' },
  ])(
    'requires the armed merge target to match the release slot ($targetId)',
    ({ releaseX, kind, targetId }) => {
      vi.useFakeTimers();
      const h = open({ withThird: true });
      harness = h;
      useElementFromPoint(h);
      h.hit.value = h.pageDrop;
      h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'page');
      dispatch('pointermove', 90, 10);
      vi.advanceTimersToNextFrame();
      vi.advanceTimersByTime(500);
      expect(h.handle.mergeTargetId.value).toBe('b');
      dispatch('pointerup', releaseX, 10);
      expect(h.commits).toEqual([{ kind, targetId }]);
    },
  );

  it('uses the final raw target while a different reordering target is stable', () => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
      ],
    });
    const h = open({ withThird: true, types: { b: 'app', c: 'app' } });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'page');
    dispatch('pointermove', 90, 10);
    vi.advanceTimersByTime(100);
    dispatch('pointermove', 91, 10);
    vi.advanceTimersToNextFrame();
    dispatch('pointermove', 170, 10);
    vi.advanceTimersToNextFrame();
    expect(h.handle.targetId.value).toBe('b');
    dispatch('pointerup', 170, 10);
    expect(h.commits).toEqual([{ kind: 'reorder', targetId: 'c' }]);
  });

  it('follows the scrolled grid while keeping the original slot ids', () => {
    vi.useFakeTimers();
    const h = open({ withThird: true, types: { b: 'app', c: 'app' } });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    Object.assign(rects.b, { top: 80 });
    Object.assign(rects.c, { left: 80, top: 260 });
    h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'page');
    dispatch('pointermove', 90, 130);
    vi.advanceTimersToNextFrame();
    expect(h.previews).toEqual(['b']);
    // 滚动前预览交换了两个磁贴。原始槽位应整体平移，不能重新按当前磁贴取槽。
    rects.grid.top -= 140;
    rects.a.left = 80;
    rects.a.top = -60;
    rects.b.left = 0;
    rects.b.top = -140;
    rects.c.top = 120;
    h.pageDrop.dispatchEvent(new Event('scroll'));
    vi.advanceTimersToNextFrame();
    expect(h.handle.targetId.value).toBe('c');
    dispatch('pointerup', 90, 130);
    expect(h.commits).toEqual([{ kind: 'reorder', targetId: 'c' }]);
  });

  it('restores original slot identities before releasing in a resized grid', async () => {
    vi.useFakeTimers();
    const h = open({
      types: { b: 'app' },
      onPreview: (target) => {
        const order = target === 'b' ? ['b', 'a'] : ['a', 'b'];
        void nextTick(() => {
          order.forEach((id, index) => {
            rects[id].left = index * 80;
          });
        });
      },
    });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'page');
    dispatch('pointermove', 90, 10);
    vi.advanceTimersToNextFrame();
    await nextTick();
    expect(rects.a.left).toBe(80);
    rects.grid.width = 320;
    window.dispatchEvent(new Event('resize'));
    dispatch('pointerup', 90, 10);
    await nextTick();
    expect(h.previews).toEqual(['b', null]);
    expect(h.commits).toEqual([{ kind: 'reorder', targetId: 'b' }]);
  });

  it.each([
    { destination: null, kind: 'none' },
    { destination: '[data-page-drop="0"]', kind: 'none' },
    { destination: '[data-folder-dropout="other"]', kind: 'none' },
    { destination: '[data-folder-dropout="current"]', kind: 'folder-out' },
  ])(
    'only drops a child out over its own folder backdrop ($destination)',
    ({ destination, kind }) => {
      const h = open({ folder: true });
      harness = h;
      useElementFromPoint(h);
      h.handle.onPointerDown(downOn(h.itemA), ITEMS.a, 'folder');
      dispatch('pointermove', 170, 10);
      h.hit.value = destination ? h.root.querySelector(destination) : null;
      dispatch('pointerup', 170, 10);
      expect(h.commits).toEqual([{ kind }]);
    },
  );

  it('does not measure or look up tiles on other pages during capture, preview and FLIP', () => {
    vi.useFakeTimers();
    const h = open();
    harness = h;
    useElementFromPoint(h);
    const offscreen = h.root.querySelector<HTMLElement>('[data-page-drop="1"]')!;
    const queries = vi.spyOn(offscreen, 'querySelectorAll');
    const measure = vi.fn(() => new DOMRect());
    Object.defineProperty(offscreen.firstElementChild!, 'getBoundingClientRect', {
      value: measure,
    });
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA), makeItem('a', 'widget'), 'page');
    dispatch('pointermove', 90, 10);
    vi.advanceTimersToNextFrame();
    const animate = vi.fn(() => ({ addEventListener: vi.fn(), cancel: vi.fn() }));
    Object.defineProperty(h.itemB, 'animate', { value: animate });
    h.handle.snapshotForFlip('a');
    rects.b.left = 100;
    h.handle.playFlip();
    expect(animate).toHaveBeenCalledOnce();
    expect(measure).not.toHaveBeenCalled();
    expect(queries).not.toHaveBeenCalled();
  });

  it('leaving the desktop root commits a no-op instead of a stale target', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.itemB;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    // 根区域之外 elementFromPoint 返回 null。
    h.hit.value = null;
    dispatch('pointermove', 900, 900);
    dispatch('pointerup', 900, 900);
    expect(h.commits).toHaveLength(1);
    expect(h.commits[0].kind).toBe('none');
  });

  it('pointercancel aborts without committing and suppresses the follow-up click', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.itemB;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    window.dispatchEvent(pointer('pointercancel', 30, 10));
    // 取消拖拽后的杂散点击不得打开链接。
    expect(h.commits).toHaveLength(0);
    expect(h.handle.consumeClickSuppression()).toBe(true);
  });

  it('Escape cancels without committing', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(h.commits).toHaveLength(0);
    expect(h.finishes).toBeGreaterThan(0);
  });

  it('blur cancels an in-flight drag so a backgrounded tab cannot commit later', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    window.dispatchEvent(new Event('blur'));
    dispatch('pointerup', 100, 10);
    expect(h.commits).toHaveLength(0);
  });

  it('holds the ghost for the settle window, then releases the dragged id', () => {
    vi.useFakeTimers();
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointerup', 30, 10);
    // 落位期间保留 `draggingId`，残影飞行时源磁贴仍是占位符。
    expect(h.handle.draggingId.value).toBe('a');
    expect(h.handle.settling.value).toBe(true);
    vi.advanceTimersByTime(250);
    expect(h.handle.draggingId.value).toBeNull();
    expect(h.handle.settling.value).toBe(false);
    vi.useRealTimers();
  });

  it('reduced motion ends settlement synchronously with no lingering dragged id', async () => {
    const h = open({ reduced: { value: true } });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    expect(h.handle.isDragging.value).toBe(true);
    dispatch('pointerup', 30, 10);
    await nextTick();
    expect(h.handle.draggingId.value).toBeNull();
    expect(h.handle.settling.value).toBe(false);
  });

  it('a pickup during settlement cancels the old flight without unmounting the new ghost', () => {
    vi.useFakeTimers();
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointerup', 30, 10);
    expect(h.handle.settling.value).toBe(true);

    // 在 200ms 落位结束前重新抓取另一个磁贴。
    h.hit.value = h.itemA;
    h.handle.onPointerDown(downOn(h.itemB, 90, 10), ITEMS.b, 'page');
    dispatch('pointermove', 120, 10);
    expect(h.handle.draggingId.value).toBe('b');

    // 旧的落位计时器不得触发并清除新手势。
    vi.advanceTimersByTime(250);
    expect(h.handle.draggingId.value).toBe('b');
    expect(h.handle.isDragging.value).toBe(true);

    dispatch('pointerup', 120, 10);
    vi.advanceTimersByTime(250);
    expect(h.handle.draggingId.value).toBeNull();
    vi.useRealTimers();
  });

  it('restores the lift resting state when the same item is picked up again', () => {
    vi.useFakeTimers();
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointerup', 30, 10);
    vi.advanceTimersByTime(250);
    const inner = h.root.querySelector<HTMLElement>('[data-drag-preview] > div')!;
    expect(inner.style.scale).toBe('');

    // Vue 替换浮层元素前可能已开始第二次手势，此时 ref 回调不会再次触发；
    // 因此必须在 drag-start 钩子中重放拿起逻辑。
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    expect(inner.style.scale).toBe('1.1');
    dispatch('pointerup', 30, 10);
    vi.useRealTimers();
  });

  it('ignores a second pointer-down while a gesture is active', () => {
    const h = open();
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    const second = downOn(h.itemB, 90, 10);
    Object.defineProperty(second, 'pointerId', { value: 2 });
    h.handle.onPointerDown(second, ITEMS.b, 'page');
    expect(h.handle.draggingId.value).toBe('a');
    dispatch('pointerup', 30, 10);
  });
});

describe('keyboard drag boundaries', () => {
  it('moves to the neighbouring tile first', () => {
    const h = open();
    harness = h;
    h.handle.startKeyboardDrag(ITEMS.a, 'page');
    h.handle.moveKeyboardTarget('right' as KeyboardDirection);
    expect(h.handle.targetId.value).toBe('b');
  });

  it('moves to the next page when there is no neighbour along the paging axis', () => {
    const h = open();
    harness = h;
    // 从最右侧磁贴开始，使“向右”在区域内没有邻居：分页轴上应跨到下一页。
    h.handle.startKeyboardDrag(ITEMS.b, 'page');
    h.handle.moveKeyboardTarget('right' as KeyboardDirection);
    expect(h.handle.targetId.value).toBe(`${PAGE_DROP_PREFIX}1`);

    h.handle.commitKeyboardDrag();
    expect(h.commits).toEqual([{ kind: 'to-page', pageIndex: 1 }]);
  });

  it('keeps cross-axis navigation inside the current page', () => {
    const h = open();
    harness = h;
    h.handle.startKeyboardDrag(ITEMS.b, 'page');
    h.handle.moveKeyboardTarget('down' as KeyboardDirection);
    expect(h.handle.targetId.value).toBe('b');
  });

  it('cancel by keyboard never commits', () => {
    const h = open();
    harness = h;
    h.handle.startKeyboardDrag(ITEMS.a, 'page');
    h.handle.moveKeyboardTarget('right' as KeyboardDirection);
    h.handle.cancelKeyboardDrag();
    expect(h.commits).toHaveLength(0);
    expect(h.handle.isKeyboardDragging.value).toBe(false);
  });

  it('exposes page drop ids through the shared prefix', () => {
    expect(`${PAGE_DROP_PREFIX}1`).toBe('__page-drop-1');
  });
});

describe('cross-page drag', () => {
  it('pages after holding the pointer at the edge and needs a re-entry for the next page', () => {
    vi.useFakeTimers();
    const pageEdge = {
      step: { value: 1 as -1 | 0 | 1 },
      edges: [] as Array<-1 | 1>,
      restores: [] as number[],
    };
    const h = open({ pageEdge });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;

    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointermove', 900, 10);
    vi.advanceTimersByTime(500);
    expect(pageEdge.edges).toEqual([1]);

    // 仍停在边缘：同一停留只切一页。
    dispatch('pointermove', 910, 10);
    vi.advanceTimersByTime(1000);
    expect(pageEdge.edges).toEqual([1]);

    // 离开后重新进入（冷却结束）才会再切一页。
    pageEdge.step.value = 0;
    dispatch('pointermove', 500, 10);
    pageEdge.step.value = 1;
    dispatch('pointermove', 900, 10);
    vi.advanceTimersByTime(500);
    expect(pageEdge.edges).toEqual([1, 1]);

    dispatch('pointerup', 900, 10);
  });

  it('restores the origin page when the cross-page drag is cancelled', () => {
    vi.useFakeTimers();
    const currentPage = { value: 0 };
    const pageEdge = {
      step: { value: 1 as -1 | 0 | 1 },
      edges: [] as Array<-1 | 1>,
      restores: [] as number[],
    };
    const h = open({ pageEdge, currentPage });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;

    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointermove', 900, 10);
    vi.advanceTimersByTime(500);
    expect(pageEdge.edges).toEqual([1]);

    // shell 在切页后更新当前页。
    currentPage.value = 1;
    h.handle.cancelPointerDrag();
    expect(pageEdge.restores).toEqual([0]);
  });

  it('scrolls a vertically overflowing page before paging', () => {
    vi.useFakeTimers();
    const pageEdge = {
      step: { value: 1 as -1 | 0 | 1 },
      edges: [] as Array<-1 | 1>,
      restores: [] as number[],
      direction: 'vertical' as DesktopScrollDirection,
    };
    const h = open({ pageEdge });
    harness = h;
    useElementFromPoint(h);
    h.hit.value = h.pageDrop;
    // 目标页还有滚动距离：边缘停留只滚动，不切页。
    Object.defineProperty(h.pageDrop, 'scrollHeight', { configurable: true, value: 1800 });
    Object.defineProperty(h.pageDrop, 'clientHeight', { configurable: true, value: 600 });
    h.pageDrop.scrollTop = 0;

    h.handle.onPointerDown(downOn(h.itemA, 10, 10), ITEMS.a, 'page');
    dispatch('pointermove', 30, 10);
    dispatch('pointermove', 900, 10);
    vi.advanceTimersByTime(500);
    expect(pageEdge.edges).toEqual([]);
    expect(h.pageDrop.scrollTop).toBeGreaterThan(0);

    dispatch('pointerup', 900, 10);
  });
});

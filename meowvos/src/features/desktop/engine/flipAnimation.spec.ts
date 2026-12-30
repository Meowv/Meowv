import { describe, expect, it, vi } from 'vitest';
import {
  FlipManager,
  computeFlipDelta,
  isNegligible,
  toFlipRect,
  type FlipRect,
} from '../engine/flipAnimation';

/**
 * FLIP 测试。
 *
 * 变换数学是纯函数，直接断言；DOM 部分用最小假元素覆盖生产环境中真正会坏的两点：
 * 拒绝对被拖元素播放动画，以及播放新动画前取消旧动画。
 */

function rect(left: number, top: number, width = 60, height = 60): FlipRect {
  return { left, top, width, height };
}

describe('computeFlipDelta', () => {
  it('returns zero translation for an unchanged rect', () => {
    expect(computeFlipDelta(rect(10, 20), rect(10, 20))).toEqual({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it('translates by the delta of the top-left corners', () => {
    const delta = computeFlipDelta(rect(10, 20), rect(110, 220));
    expect(delta.x).toBe(-100);
    expect(delta.y).toBe(-200);
  });

  it('reports the size ratio so a resized item inverts correctly', () => {
    const delta = computeFlipDelta(rect(0, 0, 60, 60), rect(0, 0, 120, 30));
    expect(delta.scaleX).toBe(2);
    expect(delta.scaleY).toBe(0.5);
  });

  it('guards against a zero-sized first rect', () => {
    const delta = computeFlipDelta(rect(0, 0, 0, 0), rect(0, 0, 60, 60));
    expect(delta.scaleX).toBe(1);
    expect(delta.scaleY).toBe(1);
  });
});

describe('isNegligible', () => {
  it('treats sub-pixel movement as no animation', () => {
    expect(isNegligible({ x: 0.2, y: -0.1, scaleX: 1, scaleY: 1 })).toBe(true);
  });

  it('does not skip a real move', () => {
    expect(isNegligible({ x: 12, y: 0, scaleX: 1, scaleY: 1 })).toBe(false);
  });

  it('does not skip a real resize', () => {
    expect(isNegligible({ x: 0, y: 0, scaleX: 1.2, scaleY: 1 })).toBe(false);
  });
});

describe('toFlipRect', () => {
  it('copies the four fields it needs', () => {
    const domRect = {
      left: 1,
      top: 2,
      width: 3,
      height: 4,
      x: 1,
      y: 2,
      right: 4,
      bottom: 6,
    } as DOMRect;
    expect(toFlipRect(domRect)).toEqual({ left: 1, top: 2, width: 3, height: 4 });
  });
});

interface FakeElement {
  hasAttribute: (name: string) => boolean;
  getBoundingClientRect: () => DOMRect;
  animate: ReturnType<typeof vi.fn>;
  element: HTMLElement;
}

function fakeElement(box: FlipRect, options: { dragging?: boolean } = {}): FakeElement {
  const animation = {
    cancel: vi.fn(),
    addEventListener: vi.fn(),
  };
  const animate = vi.fn(() => animation);
  const element = {
    hasAttribute: (name: string) => (name === 'data-dragging' ? options.dragging === true : false),
    getBoundingClientRect: () =>
      ({
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
      }) as DOMRect,
    animate,
  } as unknown as HTMLElement;

  return {
    hasAttribute: (name: string) => element.hasAttribute(name),
    getBoundingClientRect: () => element.getBoundingClientRect(),
    animate,
    element,
  };
}

describe('FlipManager', () => {
  it('does nothing when there is no snapshot', () => {
    const manager = new FlipManager({ reducedMotion: () => false });
    expect(manager.play(() => null)).toBe(0);
  });

  it('animates a moved element from its inverse transform to identity', () => {
    const manager = new FlipManager({ reducedMotion: () => false });

    manager.snapshot([['a', rect(0, 0)]]);
    const moved = fakeElement(rect(100, 0));

    const count = manager.play((key) => (key === 'a' ? moved.element : null));

    expect(count).toBe(1);
    expect(moved.animate).toHaveBeenCalledTimes(1);
    const [frames] = moved.animate.mock.calls[0] as [Array<{ transform: string }>];
    expect(frames[0]!.transform).toContain('translate3d(-100px, 0px, 0)');
    expect(frames[1]!.transform).toBe('translate3d(0, 0, 0) scale(1, 1)');
  });

  it('never animates the element being dragged', () => {
    const manager = new FlipManager({ reducedMotion: () => false });
    manager.snapshot([['a', rect(0, 0)]]);
    const dragged = fakeElement(rect(100, 0), { dragging: true });

    expect(manager.play(() => dragged.element)).toBe(0);
    expect(dragged.animate).not.toHaveBeenCalled();
  });

  it('excludes ids listed in the snapshot exclusion set', () => {
    const manager = new FlipManager({ reducedMotion: () => false });
    manager.snapshot(
      [
        ['a', rect(0, 0)],
        ['b', rect(0, 0)],
      ],
      new Set(['a']),
    );
    const a = fakeElement(rect(100, 0));
    const b = fakeElement(rect(100, 0));

    manager.play((key) => (key === 'a' ? a.element : b.element));

    expect(a.animate).not.toHaveBeenCalled();
    expect(b.animate).toHaveBeenCalledTimes(1);
  });

  it('cancels in-flight animations before starting new ones', () => {
    const manager = new FlipManager({ reducedMotion: () => false });

    manager.snapshot([['a', rect(0, 0)]]);
    const first = fakeElement(rect(50, 0));
    manager.play(() => first.element);

    // 捕获传给 `animate` 的动画对象，以便观察 cancel 调用。
    const animation = first.animate.mock.results[0]!.value as { cancel: ReturnType<typeof vi.fn> };

    manager.snapshot([['b', rect(0, 0)]]);
    const second = fakeElement(rect(50, 0));
    manager.play(() => second.element);

    expect(animation.cancel).toHaveBeenCalled();
  });

  it('skips animation entirely when reduced motion is requested', () => {
    const manager = new FlipManager({ reducedMotion: () => true });
    manager.snapshot([['a', rect(0, 0)]]);
    const moved = fakeElement(rect(100, 0));

    expect(manager.play(() => moved.element)).toBe(0);
    expect(moved.animate).not.toHaveBeenCalled();
  });

  it('skips elements that did not move enough to be visible', () => {
    const manager = new FlipManager({ reducedMotion: () => false });
    manager.snapshot([['a', rect(0, 0)]]);
    const same = fakeElement(rect(0, 0));

    expect(manager.play(() => same.element)).toBe(0);
  });

  it('drops the snapshot after playing so a second call is a no-op', () => {
    const manager = new FlipManager({ reducedMotion: () => false });
    manager.snapshot([['a', rect(0, 0)]]);
    const moved = fakeElement(rect(100, 0));

    manager.play(() => moved.element);
    expect(manager.hasSnapshot).toBe(false);
    expect(manager.play(() => moved.element)).toBe(0);
  });
});

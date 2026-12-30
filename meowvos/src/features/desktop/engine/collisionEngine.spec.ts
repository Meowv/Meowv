import { describe, expect, it } from 'vitest';
import {
  COLLISION_DISTANCE_COEFFICIENT,
  CollisionEngine,
  FOLDER_DROP_OUT_ID,
  PAGE_DROP_PREFIX,
  centreDistance,
  isSpecialZone,
  nearestCandidates,
  overlapRatio,
  type CollisionCandidate,
  type Rect,
} from '../engine/collisionEngine';
import { SORT_DEBOUNCE_FOLDER_MS, SORT_DEBOUNCE_ICON_MS } from '../engine/collisionEngine';
import type { DesktopItemType } from '@/domain/desktop';

/**
 * 碰撞测试。
 *
 * 覆盖让文件夹放置成为可能的两重保护：距离门限与按目标防抖。
 * 防抖基于时间，因此注入时钟并精确断言，而不是“等一会儿再看”。
 */

const ACTIVE: Rect = { left: 0, top: 0, width: 60, height: 60 };

const TYPES: Record<string, DesktopItemType> = {
  'link-a': 'link',
  'link-b': 'link',
  'folder-a': 'folder',
  'widget-a': 'widget',
  // 系统应用既不是文件夹也不是链接，是唯一使用快速防抖的情况。
  'app-a': 'app',
};

function lookupType(id: string): DesktopItemType | null {
  return TYPES[id] ?? null;
}

function candidate(id: string, distance: number): CollisionCandidate {
  return { id, distance };
}

describe('isSpecialZone', () => {
  it('recognises page drop zones and the folder drop-out zone', () => {
    expect(isSpecialZone(`${PAGE_DROP_PREFIX}0`)).toBe(true);
    expect(isSpecialZone(FOLDER_DROP_OUT_ID)).toBe(true);
    expect(isSpecialZone('link-a')).toBe(false);
  });
});

describe('nearestCandidates', () => {
  it('sorts by centre distance and honours the limit', () => {
    const targets = [
      { id: 'far', rect: { left: 500, top: 500, width: 10, height: 10 } },
      { id: 'near', rect: { left: 30, top: 30, width: 10, height: 10 } },
      { id: 'mid', rect: { left: 200, top: 200, width: 10, height: 10 } },
    ];

    const result = nearestCandidates(ACTIVE, targets, 2);

    expect(result.map((entry) => entry.id)).toEqual(['near', 'mid']);
  });

  it('computes euclidean centre distance', () => {
    const a: Rect = { left: 0, top: 0, width: 10, height: 10 };
    const b: Rect = { left: 30, top: 40, width: 10, height: 10 };
    expect(centreDistance(a, b)).toBe(50);
  });
});

describe('overlapRatio', () => {
  it('is 1 when one rect fully covers the other', () => {
    expect(overlapRatio(ACTIVE, { left: 10, top: 10, width: 20, height: 20 })).toBe(1);
  });

  it('is 0 when they do not touch', () => {
    expect(overlapRatio(ACTIVE, { left: 200, top: 200, width: 10, height: 10 })).toBe(0);
  });

  it('reports the covered fraction of the smaller rect', () => {
    // 60×60 激活矩形重叠一半。
    expect(overlapRatio(ACTIVE, { left: -30, top: 0, width: 60, height: 60 })).toBeCloseTo(0.5, 5);
  });

  it('is 0 for a degenerate rect', () => {
    expect(overlapRatio(ACTIVE, { left: 0, top: 0, width: 0, height: 0 })).toBe(0);
  });
});

describe('CollisionEngine', () => {
  it('rejects candidates beyond 1.5× the dragged size', () => {
    const engine = new CollisionEngine();
    // 60 × 1.5 = 90，因此 120 超范围，80 在范围内。
    const result = engine.resolve([candidate('link-a', 120)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });

    expect(result).toEqual([]);
  });

  it('always keeps special zones even when nothing is close', () => {
    const engine = new CollisionEngine();
    const result = engine.resolve(
      [candidate('link-a', 500), candidate(`${PAGE_DROP_PREFIX}1`, 900)],
      {
        activeRect: ACTIVE,
        draggedType: 'link',
        lookupType,
        now: 0,
      },
    );

    expect(result.map((entry) => entry.id)).toEqual([`${PAGE_DROP_PREFIX}1`]);
  });

  it('prefers a real icon over a special zone', () => {
    const engine = new CollisionEngine();
    const result = engine.resolve(
      [candidate(`${PAGE_DROP_PREFIX}0`, 10), candidate('link-a', 50)],
      {
        activeRect: ACTIVE,
        draggedType: 'link',
        lookupType,
        now: 0,
      },
    );

    expect(result[0]!.id).toBe('link-a');
    // 特殊区域作为末尾候选仍需可达。
    expect(result.map((entry) => entry.id)).toContain(`${PAGE_DROP_PREFIX}0`);
  });

  it('debounces a folder target for 300ms', () => {
    const engine = new CollisionEngine();

    // 首次发现：候选启动计时器，并上报（空的）稳定目标。
    engine.resolve([candidate('folder-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });
    expect(engine.stableTarget).toBeNull();

    // 299ms 时仍在等待。
    engine.resolve([candidate('folder-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS - 1,
    });
    expect(engine.stableTarget).toBeNull();

    // 恰好在防抖边界被接受。
    engine.resolve([candidate('folder-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS,
    });
    expect(engine.stableTarget).toBe('folder-a');
  });

  it('debounces a non-folder, non-link target for only 60ms', () => {
    const engine = new CollisionEngine();

    engine.resolve([candidate('app-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });
    engine.resolve([candidate('app-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_ICON_MS,
    });
    expect(engine.stableTarget).toBe('app-a');
  });

  it('gives links the same 300ms settle time as folders, because both can absorb a drop', () => {
    const engine = new CollisionEngine();

    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });
    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_ICON_MS,
    });
    expect(engine.stableTarget).toBeNull();

    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS,
    });
    expect(engine.stableTarget).toBe('link-a');
  });

  it('uses the fast debounce when the dragged item is a folder or a widget', () => {
    for (const draggedType of ['folder', 'widget'] as const) {
      const engine = new CollisionEngine();
      engine.resolve([candidate('folder-a', 10)], {
        activeRect: ACTIVE,
        draggedType,
        lookupType,
        now: 0,
      });
      engine.resolve([candidate('folder-a', 10)], {
        activeRect: ACTIVE,
        draggedType,
        lookupType,
        now: SORT_DEBOUNCE_ICON_MS,
      });
      expect(engine.stableTarget, draggedType).toBe('folder-a');
    }
  });

  it('keeps reporting the previous stable target while a new one settles', () => {
    const engine = new CollisionEngine();

    // 稳定在 link-a（链接目标适用 300ms 防抖）。
    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });
    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS,
    });
    expect(engine.stableTarget).toBe('link-a');

    // 新候选出现；在它稳定前仍须上报旧目标。
    const during = engine.resolve([candidate('link-b', 5), candidate('link-a', 20)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS + 10,
    });

    expect(during[0]!.id).toBe('link-a');
    expect(engine.stableTarget).toBe('link-a');
  });

  it('resets when the pointer moves away from everything', () => {
    const engine = new CollisionEngine();

    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: 0,
    });
    engine.resolve([candidate('link-a', 10)], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS,
    });

    engine.resolve([], {
      activeRect: ACTIVE,
      draggedType: 'link',
      lookupType,
      now: SORT_DEBOUNCE_FOLDER_MS + 50,
    });
    expect(engine.stableTarget).toBeNull();
  });

  it('exposes the distance coefficient used by the gate', () => {
    expect(COLLISION_DISTANCE_COEFFICIENT).toBe(1.5);
  });
});

import { expect, it } from 'vitest';
import { DOCK_DROP_PREFIX, DOCK_REMOVE_ID, dockPreviewPins } from './useDesktopDrag';

const pins = ['a', 'b', 'c', 'd'];

it('从页面拖入时按目标槽位插入预览项', () => {
  expect(dockPreviewPins(pins, 'x', false, `${DOCK_DROP_PREFIX}2`)).toEqual([
    'a',
    'b',
    'x',
    'c',
    'd',
  ]);
});

it('程序坞内向前或向后移动时与 pinToDock 使用同一索引修正', () => {
  expect(dockPreviewPins(pins, 'b', true, `${DOCK_DROP_PREFIX}3`)).toEqual(['a', 'c', 'b', 'd']);
  expect(dockPreviewPins(pins, 'd', true, `${DOCK_DROP_PREFIX}1`)).toEqual(['a', 'd', 'b', 'c']);
});

it('拖出程序坞时从预览中移除源项', () => {
  expect(dockPreviewPins(pins, 'c', true, DOCK_REMOVE_ID)).toEqual(['a', 'b', 'd']);
  expect(dockPreviewPins(pins, 'x', false, DOCK_REMOVE_ID)).toBeNull();
});

it('离开程序坞时清空预览，越界索引会夹到末尾', () => {
  expect(dockPreviewPins(pins, 'x', false, null)).toBeNull();
  expect(dockPreviewPins(pins, 'x', false, `${DOCK_DROP_PREFIX}99`)).toEqual([
    'a',
    'b',
    'c',
    'd',
    'x',
  ]);
});

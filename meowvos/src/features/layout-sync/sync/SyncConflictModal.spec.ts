// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import type { DesktopItem } from '@/domain/desktop';
import { allItems } from '@/features/desktop';
import { defaultT } from '@/i18n';
import SyncConflictModal from './SyncConflictModal.vue';

function show(left: DesktopItem[], right: DesktopItem[]) {
  const local = { pages: [left] };
  const layout = { pages: [right] };
  return mount(SyncConflictModal, {
    props: {
      t: defaultT,
      busy: false,
      conflict: {
        local,
        remote: { layout, updated_at: null, revision: 2, exists: true },
        localCount: allItems(local).length,
        remoteCount: allItems(layout).length,
      },
    },
  });
}

const radio: DesktopItem = { id: 'app-radio', type: 'app', title: 'private' };

it('identifies both sides of an equal-count conflict without choosing a winner', async () => {
  const modal = show([radio], [{ ...radio, id: 'app-calendar' }]);
  expect(modal.text()).toMatch(/本地数据.*比另一份多：电台.*云端数据.*比另一份多：日历/);
  expect(modal.emitted('resolve')).toBeUndefined();
  await modal.get('[data-sync-strategy="localOverwriteCloud"]').trigger('click');
  expect(modal.emitted('resolve')).toEqual([['localOverwriteCloud']]);
  modal.unmount();
});

it('counts nested items and repeated widgets without exposing untrusted labels', () => {
  const widget = (id: string): DesktopItem => ({
    id,
    type: 'widget',
    widgetType: 'radio',
    title: 'private',
  });
  const modal = show(
    [
      { id: 'f', type: 'folder', title: 'private', children: [widget('a'), radio] },
      widget('b'),
      widget('c'),
      { ...radio, id: 'private' },
      { ...radio, type: 'link', id: 'link', url: 'https://private.invalid' },
      { ...widget('unknown'), widgetType: 'private' } as unknown as DesktopItem,
    ],
    [widget('d'), radio],
  );
  expect(modal.text()).toContain('电台小组件 × 2');
  expect(modal.text()).toContain('其他小组件');
  expect(modal.text()).not.toContain('private');
  modal.unmount();
});

it('does not claim equality for moves and content-only changes', () => {
  const modal = show([radio], [{ ...radio, position: { col: 1, row: 3 }, title: 'other' }]);
  expect(modal.text()).not.toContain('比另一份多');
  expect(modal.text()).toContain('位置、内容和设置仍可能不同');
  modal.unmount();
});

it('offers postponement without emitting a resolve choice, and blocks applying a stale preview', async () => {
  const modal = show([radio], [{ ...radio, id: 'app-calendar' }]);
  await modal.get('[data-sync-conflict-later]').trigger('click');
  expect(modal.emitted('later')).toEqual([[]]);
  expect(modal.emitted('resolve')).toBeUndefined();
  await modal.setProps({ reviewFailed: true });
  expect(modal.findAll('[data-sync-strategy]')).toHaveLength(0);
  expect(modal.get('[role="alert"]').text()).toContain('未能确认云端最新布局');
  const retry = modal.findAll('button').find((button) => button.text() === '重试');
  expect(retry).toBeDefined();
  await retry!.trigger('click');
  expect(modal.emitted('retry')).toEqual([[]]);
  modal.unmount();
});

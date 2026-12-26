import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  clearToasts,
  confirmToast,
  dismissToast,
  dismissToastKey,
  pauseToast,
  resumeToast,
  showToast,
  toastItems,
} from './useToast';

beforeEach(() => {
  vi.useFakeTimers();
  clearToasts();
});

afterEach(() => {
  clearToasts();
  vi.useRealTimers();
});

it.each([
  ['info', 2800],
  ['success', 2800],
  ['warning', 4500],
  ['error', 5000],
] as const)('removes %s after %d ms', (kind, duration) => {
  showToast('通知内容', { kind });
  expect(toastItems.value[0]?.kind).toBe(kind);
  vi.advanceTimersByTime(duration - 1);
  expect(toastItems.value).toHaveLength(1);

  vi.advanceTimersByTime(1);
  expect(toastItems.value).toHaveLength(0);
});

it('keeps a toast with an action visible longer', () => {
  const action = { label: '重试', run: vi.fn() };
  showToast('同步失败', { kind: 'error', action });

  vi.advanceTimersByTime(6499);
  expect(toastItems.value).toHaveLength(1);

  vi.advanceTimersByTime(1);
  expect(toastItems.value).toHaveLength(0);
});

it('reuses the same entry for a persistent status key', () => {
  const first = showToast('连接失败', { kind: 'error', key: 'health' });
  vi.advanceTimersByTime(1500);
  const second = showToast('连接失败', { kind: 'error', key: 'health' });

  expect(second).toBe(first);
  expect(toastItems.value).toHaveLength(1);

  vi.advanceTimersByTime(1999);
  expect(toastItems.value).toHaveLength(1);
});

it('dismisses by id and by key', () => {
  const id = showToast('普通提示', { key: 'one' });
  showToast('另一条', { key: 'two' });

  dismissToast(id);
  expect(toastItems.value.map((item) => item.key)).toEqual(['two']);

  dismissToastKey('two');
  expect(toastItems.value).toHaveLength(0);
});

it('drops queued toasts when cleared', () => {
  showToast('a');
  showToast('b');
  clearToasts();
  expect(toastItems.value).toHaveLength(0);
});

it('runs only the remaining custom time after both hover and focus have ended', () => {
  const id = showToast('带重试的通知', { duration: 1000, action: { label: '重试', run: vi.fn() } });
  vi.advanceTimersByTime(400);
  pauseToast(id, 'hover');
  pauseToast(id, 'focus');
  vi.advanceTimersByTime(10000);
  resumeToast(id, 'hover');
  vi.advanceTimersByTime(10000);
  expect(toastItems.value.map((item) => item.id)).toEqual([id]);
  resumeToast(id, 'focus');

  vi.advanceTimersByTime(599);
  expect(toastItems.value).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(toastItems.value).toHaveLength(0);
});

it('refreshes time for a duplicate without restarting a paused clock', () => {
  const id = showToast('连接失败', { key: 'health', duration: 2000 });
  vi.advanceTimersByTime(1600);
  pauseToast(id, 'focus');
  expect(showToast('再次连接失败', { key: 'health', duration: 700 })).toBe(id);
  vi.advanceTimersByTime(3000);
  expect(toastItems.value[0]?.message).toBe('再次连接失败');

  resumeToast(id, 'focus');
  vi.advanceTimersByTime(699);
  expect(toastItems.value).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(toastItems.value).toHaveLength(0);
});

it('starts queued clocks only when a slot opens and can cancel queued keys', () => {
  const visible = Array.from({ length: 4 }, (_, index) =>
    showToast(`第 ${index + 1} 条`, { duration: 10000 }),
  );
  const waiting = showToast('等待显示', { key: 'waiting', duration: 50 });
  expect(showToast('更新排队通知', { key: 'waiting', duration: 100 })).toBe(waiting);
  showToast('已恢复的状态', { key: 'cancelled' });
  dismissToastKey('cancelled');

  vi.advanceTimersByTime(8000);
  expect(toastItems.value.map((item) => item.id)).toEqual(visible);
  dismissToast(visible[0]!);
  expect(toastItems.value.at(-1)?.message).toBe('更新排队通知');
  vi.advanceTimersByTime(99);
  expect(toastItems.value).toHaveLength(4);
  vi.advanceTimersByTime(1);
  expect(toastItems.value.map((item) => item.id)).toEqual(visible.slice(1));
});

it('reports why a toast ended and lets a replacement cancel the previous one', () => {
  const reasons: string[] = [];
  showToast('第一条', { key: 'state', onDismiss: (reason) => reasons.push(reason) });
  showToast('第二条', { key: 'state', onDismiss: (reason) => reasons.push(reason) });
  dismissToastKey('state');
  expect(reasons).toEqual(['replaced', 'close']);
});

it('confirm toast resolves true only through its action', async () => {
  const result = confirmToast({ message: '确定删除？', confirmLabel: '删除', key: 'confirm:test' });
  const item = toastItems.value[0]!;
  expect(item.message).toBe('确定删除？');
  expect(item.key).toBe('confirm:test');
  expect(item.action?.label).toBe('删除');

  // 与 GlobalToast 的执行顺序一致：先按 action 结束提示，再执行动作。
  dismissToast(item.id, 'action');
  item.action?.run();
  await expect(result).resolves.toBe(true);
});

it('confirm toast resolves false on timeout, close, and replacement', async () => {
  const timedOut = confirmToast({
    message: '确定删除？',
    confirmLabel: '删除',
    key: 'confirm:a',
    duration: 100,
  });
  vi.advanceTimersByTime(100);
  await expect(timedOut).resolves.toBe(false);

  const closed = confirmToast({ message: '确定删除？', confirmLabel: '删除', key: 'confirm:b' });
  dismissToast(toastItems.value[0]!.id);
  await expect(closed).resolves.toBe(false);

  const replaced = confirmToast({ message: '第一条', confirmLabel: '删除', key: 'confirm:c' });
  const next = confirmToast({ message: '第二条', confirmLabel: '删除', key: 'confirm:c' });
  await expect(replaced).resolves.toBe(false);
  clearToasts();
  await expect(next).resolves.toBe(false);
});

it('keeps confirmations with different keys side by side', async () => {
  const importLayout = confirmToast({
    message: '共 29 项，分布在 2 页',
    confirmLabel: '应用',
    key: 'confirm:import',
  });
  const signOut = confirmToast({
    message: '退出后将切换到访客桌面。',
    confirmLabel: '退出登录',
    key: 'confirm:sign-out',
  });
  expect(toastItems.value.map((item) => item.key)).toEqual(['confirm:sign-out', 'confirm:import']);

  const signOutItem = toastItems.value[0]!;
  dismissToast(signOutItem.id, 'action');
  signOutItem.action?.run();
  await expect(signOut).resolves.toBe(true);
  expect(toastItems.value.map((item) => item.key)).toEqual(['confirm:import']);

  const importItem = toastItems.value[0]!;
  dismissToast(importItem.id, 'action');
  importItem.action?.run();
  await expect(importLayout).resolves.toBe(true);
});

it('preserves remaining time when priority items push a toast out of view', () => {
  for (let i = 0; i < 3; i++) showToast(String(i), { duration: 20000 });
  const last = showToast('撤销', { duration: 3000 });
  vi.advanceTimersByTime(1000);
  const priority = showToast('确认', { priority: true, duration: 10000 });
  vi.advanceTimersByTime(4000);
  dismissToast(priority);
  expect(toastItems.value.at(-1)?.id).toBe(last);
  vi.advanceTimersByTime(1999);
  expect(toastItems.value.at(-1)?.id).toBe(last);
  vi.advanceTimersByTime(1);
  expect(toastItems.value).toHaveLength(3);
});
it('cancels old decisions and hides notifications while locked', async () => {
  const { lockOverlays } = await import('./useToast');
  const answer = confirmToast({ key: 'confirm:old', message: '旧操作', confirmLabel: '确定' });
  try {
    lockOverlays(true);
    expect(await answer).toBe(false);
    showToast('等待解锁');
    vi.advanceTimersByTime(10000);
    expect(toastItems.value).toHaveLength(0);
  } finally {
    lockOverlays(false);
  }
  expect(toastItems.value.map((row) => row.message)).toEqual(['等待解锁']);
});

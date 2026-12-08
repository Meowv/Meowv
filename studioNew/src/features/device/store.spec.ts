import { createPinia, setActivePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { useDeviceStore } from './store';

afterEach(() => vi.unstubAllGlobals());

it('reports available network and battery fields, then releases listeners on stop', async () => {
  setActivePinia(createPinia());
  const connection = Object.assign(new EventTarget(), { effectiveType: '4g' });
  const battery = Object.assign(new EventTarget(), {
    level: 1,
    charging: true,
    chargingTime: 0,
    dischargingTime: Infinity,
  });
  const browser = { onLine: true, connection, getBattery: async () => battery };
  vi.stubGlobal('navigator', browser);
  const device = useDeviceStore();
  await device.start();
  expect(device.network).toMatchObject({ online: true, type: null, effectiveType: '4g' });
  expect(device.battery).toMatchObject({ level: 1, charging: true, dischargingTime: null });
  battery.level = 0.15;
  battery.dispatchEvent(new Event('levelchange'));
  expect(device.battery?.level).toBe(0.15);
  browser.onLine = false;
  window.dispatchEvent(new Event('offline'));
  expect(device.network).toMatchObject({ online: false, type: null, effectiveType: null });

  device.stop();
  browser.onLine = true;
  window.dispatchEvent(new Event('online'));
  battery.dispatchEvent(new Event('levelchange'));
  expect(device.battery).toBeNull();
  expect(device.network.online).toBe(false);
});

it('releases a screen wake lock that resolves after the desktop is locked', async () => {
  setActivePinia(createPinia());
  let finish!: (value: WakeLockSentinel) => void;
  const sentinel = Object.assign(new EventTarget(), {
    released: false,
    release: vi.fn(async () => {}),
  });
  const request = vi.fn(
    () =>
      new Promise<WakeLockSentinel>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('navigator', { onLine: true, wakeLock: { request } });
  const device = useDeviceStore();
  await device.start();
  try {
    device.toggleWakeLock();
    device.setLocked(true);
    finish(sentinel as unknown as WakeLockSentinel);
    await vi.waitFor(() => expect(sentinel.release).toHaveBeenCalledOnce());
    expect(device.wakeLockActive).toBe(false);
    device.setLocked(false);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    device.stop();
  }
});

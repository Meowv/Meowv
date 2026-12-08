import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

interface NetworkConnection extends EventTarget {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface BatteryManager extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

type DeviceNavigator = Navigator & {
  connection?: NetworkConnection;
  getBattery?: () => Promise<BatteryManager>;
};

const batteryEvents = [
  'levelchange',
  'chargingchange',
  'chargingtimechange',
  'dischargingtimechange',
];
const estimate = (value?: number) =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : null;

export const useDeviceStore = defineStore('device', () => {
  const browser: DeviceNavigator = navigator;
  const network = ref({
    online: browser.onLine,
    type: null as string | null,
    effectiveType: null as string | null,
    downlink: null as number | null,
    rtt: null as number | null,
    saveData: null as boolean | null,
  });
  const battery = ref<{
    level: number;
    charging: boolean;
    chargingTime: number | null;
    dischargingTime: number | null;
  } | null>(null);
  const fullscreen = ref(false);
  const wakeLockActive = ref(false);
  const wakeLockWanted = ref(false);
  const wakeLockPending = ref(false);
  const wakeLockSupported = typeof browser.wakeLock?.request === 'function';
  const fullscreenSupported = computed(
    () =>
      document.fullscreenEnabled === true &&
      typeof document.documentElement.requestFullscreen === 'function',
  );
  const error = ref<'wakeLockFailed' | 'fullscreenFailed'>();
  let suspended = false;
  let generation = 0;
  let running = false;
  let connection: NetworkConnection | undefined;
  let batteryManager: BatteryManager | undefined;
  let sentinel: WakeLockSentinel | undefined;

  function readNetwork() {
    const status = browser.onLine ? connection : undefined;
    network.value = {
      online: browser.onLine,
      type: status?.type ?? null,
      effectiveType: status?.effectiveType ?? null,
      downlink: estimate(status?.downlink),
      rtt: estimate(status?.rtt),
      saveData: status?.saveData ?? null,
    };
  }

  function readBattery() {
    const source = batteryManager;
    battery.value =
      source && Number.isFinite(source.level)
        ? {
            level: Math.min(1, Math.max(0, source.level)),
            charging: source.charging,
            chargingTime: estimate(source.chargingTime),
            dischargingTime: estimate(source.dischargingTime),
          }
        : null;
  }

  function readFullscreen() {
    fullscreen.value = document.fullscreenElement === document.documentElement;
  }

  function onWakeRelease() {
    if (!sentinel?.released) return;
    sentinel = undefined;
    wakeLockActive.value = false;
  }

  function releaseWakeLock() {
    const current = sentinel;
    sentinel = undefined;
    wakeLockActive.value = false;
    current?.removeEventListener('release', onWakeRelease);
    if (current && !current.released) void current.release().catch(() => {});
  }

  function canAcquireWakeLock() {
    return running && wakeLockWanted.value && !suspended && !document.hidden;
  }

  async function acquireWakeLock() {
    if (!wakeLockSupported || !canAcquireWakeLock() || sentinel || wakeLockPending.value) return;
    const current = generation;
    wakeLockPending.value = true;
    try {
      const lock = await browser.wakeLock.request('screen');
      if (current !== generation || !canAcquireWakeLock()) {
        if (!lock.released) await lock.release();
        return;
      }
      if (lock.released) return;
      sentinel = lock;
      wakeLockActive.value = true;
      lock.addEventListener('release', onWakeRelease, { once: true });
    } catch {
      if (current === generation && canAcquireWakeLock()) error.value = 'wakeLockFailed';
    } finally {
      if (current === generation) wakeLockPending.value = false;
    }
  }

  function refreshWakeLock() {
    if (canAcquireWakeLock()) void acquireWakeLock();
    else releaseWakeLock();
  }

  function setLocked(locked: boolean) {
    suspended = locked;
    refreshWakeLock();
  }

  function toggleWakeLock() {
    error.value = undefined;
    wakeLockWanted.value = !wakeLockActive.value;
    refreshWakeLock();
  }

  async function toggleFullscreen() {
    if (!fullscreenSupported.value) return;
    error.value = undefined;
    try {
      if (document.fullscreenElement === document.documentElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      error.value = 'fullscreenFailed';
    }
  }

  async function start() {
    if (running) return;
    running = true;
    const current = ++generation;
    connection = browser.connection;
    connection?.addEventListener('change', readNetwork);
    window.addEventListener('online', readNetwork);
    window.addEventListener('offline', readNetwork);
    document.addEventListener('fullscreenchange', readFullscreen);
    document.addEventListener('visibilitychange', refreshWakeLock);
    readNetwork();
    readFullscreen();
    try {
      const manager = await browser.getBattery?.();
      if (!manager || current !== generation) return;
      batteryManager = manager;
      batteryEvents.forEach((event) => manager.addEventListener(event, readBattery));
      readBattery();
    } catch {
      if (current === generation) battery.value = null;
    }
  }

  function stop() {
    if (!running) return;
    running = false;
    generation++;
    connection?.removeEventListener('change', readNetwork);
    window.removeEventListener('online', readNetwork);
    window.removeEventListener('offline', readNetwork);
    document.removeEventListener('fullscreenchange', readFullscreen);
    document.removeEventListener('visibilitychange', refreshWakeLock);
    batteryEvents.forEach((event) => batteryManager?.removeEventListener(event, readBattery));
    batteryManager = undefined;
    connection = undefined;
    battery.value = null;
    wakeLockWanted.value = false;
    wakeLockPending.value = false;
    error.value = undefined;
    releaseWakeLock();
  }

  return {
    network,
    battery,
    start,
    stop,
    setLocked,
    fullscreen,
    fullscreenSupported,
    toggleFullscreen,
    wakeLockActive,
    wakeLockPending,
    wakeLockSupported,
    toggleWakeLock,
    error,
  };
});

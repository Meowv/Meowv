import { reactive, watch } from 'vue';
import { useDeviceStore } from '@/features/device';
import { usePreferencesStore } from '@/features/preferences';
import { showToast } from '@/shared/composables/useToast';
import type { ControlDefinition, ControlHost, ControlContext } from './registry';

export function useControlRuntime(host: ControlHost) {
  const preferences = usePreferencesStore();
  const device = useDeviceStore();
  const t = preferences.t;
  const pending = reactive(new Set<string>());
  const context: ControlContext = {
    get dynamicWallpaper() {
      return host.dynamicWallpaper;
    },
    get wallpaperPaused() {
      return host.wallpaperPaused;
    },
    get wallpaperLoading() {
      return host.wallpaperLoading;
    },
    toggleWallpaper: host.toggleWallpaper,
    nextWallpaper: host.nextWallpaper,
    openApp: host.openApp,
    lock: host.lock,
    preferences,
    device,
    t,
  };

  watch(
    () => device.error,
    (error) => {
      if (error) showToast(t(`menuBar.${error}`), { kind: 'error', key: `device-${error}` });
    },
  );

  const available = (control: ControlDefinition) => control.available?.(context) ?? true;
  const state = (control: ControlDefinition) => control.state?.(context) ?? {};
  const busy = (control: ControlDefinition) => pending.has(control.id) || !!state(control).pending;

  async function execute(control: ControlDefinition, action = control.run) {
    if (!action || !available(control) || busy(control)) return;
    pending.add(control.id);
    try {
      if ((await action(context)) === false) throw new Error('preference-save-failed');
    } catch {
      showToast(t('menuBar.preferenceFailed'), { kind: 'error', key: 'control-preference-failed' });
    } finally {
      pending.delete(control.id);
    }
  }

  return { context, available, state, busy, execute, t };
}

export type ControlRuntime = ReturnType<typeof useControlRuntime>;

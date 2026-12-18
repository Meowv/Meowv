import { ref, watch } from 'vue';
import type { BootstrapResult } from '@/contracts/boot';
import type { AnalyticsPreference } from '@/contracts/analytics';

const key = 'analytics-enabled';

export function initAnalytics(scope: BootstrapResult['scopeStorage']): AnalyticsPreference {
  const enabled = ref(false);
  let revision = 0;
  let frame: HTMLIFrameElement | undefined;
  function apply(value: boolean) {
    enabled.value = value;
    frame?.remove();
    frame = undefined;
    if (!value || !import.meta.env.PROD) return;
    const child = document.createElement('iframe');
    child.hidden = true;
    child.title = 'Google Analytics';
    child.setAttribute('sandbox', 'allow-scripts');
    child.referrerPolicy = 'no-referrer';
    child.src = import.meta.env.BASE_URL + 'assets/analytics.html';
    child.onload = () => {
      if (frame === child) child.contentWindow?.postMessage('page_view', '*');
    };
    frame = child;
    document.body.append(child);
  }
  watch(
    scope,
    async (storage) => {
      const current = ++revision;
      apply(false);
      const saved = await storage?.get(key).catch(() => null);
      if (current === revision && saved === 'true') apply(true);
    },
    { immediate: true, flush: 'sync' },
  );
  return {
    enabled,
    async setEnabled(value) {
      const storage = scope.value;
      if (!storage) throw new Error('Storage unavailable');
      const current = ++revision;
      if (!value) apply(false);
      await storage.set(key, String(value));
      if (current === revision && value) apply(true);
    },
  };
}

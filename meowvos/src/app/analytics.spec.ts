import { afterEach, it, expect, vi } from 'vitest';
import { shallowRef } from 'vue';
import { flushPromises } from '@vue/test-utils';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { initAnalytics } from './analytics';

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.replaceChildren();
});
it.each([true, false])(
  'isolates opt-in analytics and resets on account switch (prod=%s)',
  async (prod) => {
    vi.stubEnv('PROD', prod);
    const scope = shallowRef<ScopedStorage | null>(
      new ScopedStorage(new MemoryStorageAdapter(), {
        serverOrigin: location.origin,
        userId: null,
      }),
    );
    const pref = initAnalytics(scope);
    await flushPromises();
    expect(document.querySelector('iframe')).toBeNull();
    await pref.setEnabled(true);
    expect(document.head.querySelector('script[src*="googletagmanager"]')).toBeNull();
    const frame = document.querySelector('iframe');
    if (prod) {
      expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
      expect(frame?.referrerPolicy).toBe('no-referrer');
    } else expect(frame).toBeNull();
    await pref.setEnabled(false);
    expect(document.querySelector('iframe')).toBeNull();
    await pref.setEnabled(true);
    scope.value = null;
    expect(document.querySelector('iframe')).toBeNull();
    expect(pref.enabled.value).toBe(false);
  },
);

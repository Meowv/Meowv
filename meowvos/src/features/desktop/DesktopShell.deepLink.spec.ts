import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { useWindowsStore } from '@/app/windows/windows';
import { ApiClient, setApiClient } from '@/core/api/client';
import DesktopShell from './DesktopShell.vue';
import { useDesktopStore } from './stores/desktop';

let desktop: VueWrapper | undefined;

beforeEach(() => {
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os' }));
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  desktop?.unmount();
  desktop = undefined;
  setApiClient(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mountDesktop(deepLinkApp?: string) {
  const pinia = createPinia();
  const store = useDesktopStore(pinia);
  store.restoreStorage(null, { layout: { pages: [[]] }, pendingSync: false });
  desktop = mount(DesktopShell, {
    attachTo: document.body,
    props: deepLinkApp === undefined ? undefined : { deepLinkApp },
    global: { plugins: [pinia], provide: { [BOOT_RESULT_KEY as symbol]: undefined } },
  });
  await flushPromises();
  return { windows: useWindowsStore(pinia), wrapper: desktop };
}

it('opens the app addressed by the current route', async () => {
  const { windows } = await mountDesktop('calculator');
  expect(windows.isOpen('calculator')).toBe(true);
});

it('opens an app when the route changes to its path', async () => {
  const { windows, wrapper } = await mountDesktop();
  expect(windows.isOpen('calculator')).toBe(false);
  await wrapper.setProps({ deepLinkApp: 'calculator' });
  await flushPromises();
  expect(windows.isOpen('calculator')).toBe(true);
});

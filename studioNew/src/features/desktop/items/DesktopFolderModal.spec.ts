import { mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ApiClient, setApiClient } from '@/core/api/client';
import type { DesktopItem } from '@/domain/desktop';
import DesktopShell from '../DesktopShell.vue';
import { useDesktopStore } from '../stores/desktop';

let desktop: VueWrapper | undefined;

function link(id: string): DesktopItem {
  return { id, title: id, type: 'link', url: `https://example.test/${id}` };
}

function openFolder(children: DesktopItem[]): VueWrapper {
  const pinia = createPinia();
  const store = useDesktopStore(pinia);
  store.restoreStorage(null, {
    layout: { pages: [[{ id: 'folder', title: 'Folder', type: 'folder', children }]] },
    pendingSync: false,
  });
  const wrapper = mount(DesktopShell, {
    attachTo: document.body,
    global: { plugins: [pinia], provide: { [BOOT_RESULT_KEY as symbol]: undefined } },
  });
  desktop = wrapper;
  wrapper.get<HTMLElement>('[data-item-id="folder"]').element.click();
  return wrapper;
}

function panel(wrapper: VueWrapper): HTMLElement {
  return wrapper.get<HTMLElement>('[data-window-id="folder"]').element;
}

beforeEach(() => {
  setApiClient(new ApiClient({ baseUrl: '/api/studio' }));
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

it('空文件夹也用 8 列默认宽度与最小高度，添加按钮按默认 grid 顺序排列而非居中', async () => {
  const wrapper = openFolder([]);
  await nextTick();

  // 空文件夹与有内容的文件夹共用 808px 默认宽度，高度至少预留 3 行（370px）。
  expect(panel(wrapper).style.width).toBe('808px');
  expect(panel(wrapper).style.height).toBe('370px');

  const add = wrapper.get<HTMLElement>('[data-folder-add]').element;
  expect(add.parentElement?.classList.contains('folder-grid')).toBe(true);
  expect(document.querySelector('.folder-content--empty')).toBeNull();
});

it('有内容的文件夹高度按实际行数，不被空文件夹下限撑高', async () => {
  const wrapper = openFolder([link('a')]);
  await nextTick();

  // 1 个子项 + 添加按钮共 2 格，单行高度 94 + 92 = 186px。
  expect(panel(wrapper).style.height).toBe('186px');
});

it('添加按钮文案为“添加链接”并使用 link-add 图标', async () => {
  const wrapper = openFolder([link('a')]);
  await nextTick();

  const add = wrapper.get('[data-folder-add]');
  expect(add.text()).toContain('添加链接');
  expect(add.get('svg').attributes('class')).toContain('tabler-icon-link-plus');
});

it('满 8 列与超过 8 列的文件夹默认宽度都保持 808px', async () => {
  const wrapper = openFolder(Array.from({ length: 10 }, (_, i) => link(`l${i}`)));
  await nextTick();
  expect(panel(wrapper).style.width).toBe('808px');
});

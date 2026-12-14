import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { version } from '../../../package.json';
import AboutSystem from './AboutSystem.vue';

const edgeUserAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0';

const restore: Array<() => void> = [];

function stubNavigator(values: { userAgent?: string; storage?: unknown }): void {
  for (const [key, value] of Object.entries(values)) {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, key);
    Object.defineProperty(navigator, key, { configurable: true, value });
    restore.push(() => {
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else delete (navigator as unknown as Record<string, unknown>)[key];
    });
  }
}

function mountAbout() {
  return mount(AboutSystem, { props: { t: defaultT }, global: { plugins: [createPinia()] } });
}

function rows(wrapper: ReturnType<typeof mountAbout>): Array<[string, string]> {
  return wrapper.findAll('.about-spec').map((row) => [row.get('dt').text(), row.get('dd').text()]);
}

afterEach(() => {
  for (const undo of restore.splice(0)) undo();
  vi.restoreAllMocks();
});

it('renders the brand card with the detected environment', async () => {
  stubNavigator({
    userAgent: edgeUserAgent,
    storage: { estimate: async () => ({ usage: 13_421_772 }) },
  });

  const wrapper = mountAbout();
  await flushPromises();

  expect(wrapper.get('.about-name').text()).toBe('Meowv OS');
  expect(wrapper.get('.about-version').text()).toBe(defaultT('about.version', { version }));
  expect(rows(wrapper)).toEqual([
    ['操作系统', 'macOS'],
    ['浏览器', 'Microsoft Edge'],
    ['浏览器版本', '152.0.0.0'],
    ['屏幕分辨率', `${screen.width} × ${screen.height}`],
    ['界面语言', '简体中文'],
    ['本地存储', '12.8 MB'],
  ]);

  expect(wrapper.get('.about-copyright').text()).toBe(
    `© ${new Date().getFullYear()} Meowv. All rights reserved.`,
  );
  // 仓库入口在标题栏，正文不再放链接。
  expect(wrapper.find('.about-system a').exists()).toBe(false);
  wrapper.unmount();
});

it('hides the storage row when the estimate is unavailable', async () => {
  stubNavigator({
    userAgent: edgeUserAgent,
    storage: {
      estimate: async () => {
        throw new Error('denied');
      },
    },
  });

  const wrapper = mountAbout();
  await flushPromises();

  expect(rows(wrapper).map(([label]) => label)).toEqual([
    '操作系统',
    '浏览器',
    '浏览器版本',
    '屏幕分辨率',
    '界面语言',
  ]);
  wrapper.unmount();
});

it('falls back to 未知 when the browser cannot be identified', async () => {
  stubNavigator({ userAgent: 'Mozilla/5.0 (compatible; Bot/1.0)', storage: undefined });

  const wrapper = mountAbout();
  await flushPromises();

  expect(rows(wrapper)).toEqual([
    ['操作系统', '未知'],
    ['浏览器', '未知'],
    ['浏览器版本', '未知'],
    ['屏幕分辨率', `${screen.width} × ${screen.height}`],
    ['界面语言', '简体中文'],
  ]);
  wrapper.unmount();
});

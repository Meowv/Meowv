import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { meowvOSApi } from '@/core/api';
import CameraApp from './CameraApp.vue';

const makePlayer = vi.hoisted(() => vi.fn());
vi.mock('./playback', async (load) => ({
  ...(await load<typeof import('./playback')>()),
  playback: makePlayer,
}));
vi.mock('@/features/account', () => ({
  useAuthStore: () => ({ userId: 'test', isVerified: true, sessionGeneration: 1 }),
}));

const cleanup: (() => void)[] = [];
const devices = [
  { deviceFingerprint: '012345abcdef', displayName: '入口', isOnline: true, model: '测试' },
  { deviceFingerprint: '012345abcde0', displayName: '楼道', isOnline: true, model: '测试' },
];
function shadow(name: string, descriptor: PropertyDescriptor) {
  const old = Object.getOwnPropertyDescriptor(document, name);
  Object.defineProperty(document, name, { configurable: true, ...descriptor });
  cleanup.push(() => {
    if (old) Object.defineProperty(document, name, old);
    else Reflect.deleteProperty(document, name);
  });
}
async function mountCamera() {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(meowvOSApi.camera, 'access').mockResolvedValue({
    authorized: true,
    serviceAvailable: true,
    status: 'authorized',
  });
  vi.spyOn(meowvOSApi.camera, 'devices').mockResolvedValue(devices);
  const player = { start: vi.fn(), stop: vi.fn(), move: vi.fn() };
  makePlayer.mockImplementation((_, __, update) => {
    player.start.mockImplementation(async () => update('playing', true));
    return player;
  });
  const wrapper = mount(CameraApp, {
    attachTo: document.body,
    props: { visible: true, login: vi.fn() },
  });
  let fullscreen: Element | null = null;
  function updateFullscreen(element: Element | null) {
    fullscreen = element;
    document.dispatchEvent(new Event('fullscreenchange', { bubbles: true }));
  }
  const request = vi.fn().mockResolvedValue(undefined);
  const exit = vi.fn(async () => updateFullscreen(null));
  shadow('fullscreenElement', { get: () => fullscreen });
  shadow('fullscreenEnabled', { value: true });
  shadow('exitFullscreen', { value: exit });
  Object.defineProperty(wrapper.element, 'requestFullscreen', {
    configurable: true,
    value: request,
  });
  // 先卸载页面，再恢复文档的原始 Fullscreen 属性。
  cleanup.push(() => wrapper.unmount());
  await flushPromises();
  const toggle = wrapper.get('main header button');
  const full = () => wrapper.get('footer button:last-child');
  return { wrapper, toggle, full, request, exit, updateFullscreen, player };
}
afterEach(() => {
  cleanup
    .splice(0)
    .reverse()
    .forEach((run) => run());
  vi.restoreAllMocks();
  makePlayer.mockReset();
});

it.each([false, true])('原生全屏设备可操作；退出恢复普通侧栏 (预先隐藏: %s)', async (collapsed) => {
  const { wrapper, toggle, full, request, updateFullscreen, player } = await mountCamera();
  if (collapsed) await toggle.trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  const video = wrapper.get('video').element;

  await full().trigger('click');
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.contexts[0]).toBe(wrapper.element);
  expect(full().text()).toBe('视频全屏');
  updateFullscreen(wrapper.element);
  await flushPromises();
  expect(full().text()).toBe('退出视频全屏');
  expect(wrapper.find('aside').exists()).toBe(false);

  await toggle.trigger('click');
  const aside = wrapper.get('aside');
  expect(document.fullscreenElement?.contains(aside.element)).toBe(true);
  expect(wrapper.get('main').element.hasAttribute('inert')).toBe(true);
  expect(document.activeElement).toBe(aside.get('.drawer-close').element);
  expect(toggle.attributes('aria-controls')).toBe(aside.attributes('id'));
  await aside.get('[aria-pressed="true"]').trigger('click');
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(document.activeElement).toBe(toggle.element);
  expect(player.stop).not.toHaveBeenCalled();
  expect(wrapper.get('video').element).toBe(video);

  await toggle.trigger('click');
  await wrapper.get('aside > button:last-child').trigger('click');
  expect(player.stop).toHaveBeenCalledOnce();
  expect(player.start).toHaveBeenCalledOnce();
  expect(wrapper.get('main header b').text()).toBe('楼道');

  updateFullscreen(null);
  await flushPromises();
  expect(full().text()).toBe('视频全屏');
  expect(wrapper.find('aside').exists()).toBe(!collapsed);
  expect(wrapper.get('video').element).toBe(video);
  expect(document.activeElement).toBe(full().element);
});

it('浏览器不支持或拒绝时有提示，不伪造全屏状态', async () => {
  const { wrapper, full, request } = await mountCamera();
  shadow('fullscreenEnabled', { value: false });
  await full().trigger('click');
  expect(wrapper.get('[role="status"]').text()).toBe('当前浏览器不支持视频全屏');
  expect(request).not.toHaveBeenCalled();

  shadow('fullscreenEnabled', { value: true });
  request.mockRejectedValueOnce(new Error('denied'));
  await full().trigger('click');
  await flushPromises();
  expect(wrapper.get('[role="status"]').text()).toBe('无法进入视频全屏');
  expect(full().text()).toBe('视频全屏');
  expect(wrapper.find('aside').exists()).toBe(true);
});

it('应用 Esc 优先收起已打开的全屏设备层；失去可见性仍释放播放', async () => {
  const { wrapper, toggle, full, exit, updateFullscreen, player } = await mountCamera();
  await wrapper.get('.viewport button').trigger('click');
  updateFullscreen(wrapper.element);
  await flushPromises();
  await toggle.trigger('click');
  const closeButton = wrapper.get('.drawer-close');
  const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  closeButton.element.dispatchEvent(key);
  await flushPromises();
  expect(key.defaultPrevented).toBe(true);
  expect(exit).not.toHaveBeenCalled();
  expect(full().text()).toBe('退出视频全屏');
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(document.activeElement).toBe(toggle.element);

  await wrapper.setProps({ visible: false });
  expect(player.stop).toHaveBeenCalledOnce();
  expect(exit).toHaveBeenCalledOnce();
  expect(document.fullscreenElement).toBeNull();
  expect(wrapper.find('aside > button').exists()).toBe(false);
});

it('入口失效后只退出自己的全屏，迟到的进入请求不留下全屏与播放器', async () => {
  const { wrapper, full, request, exit, updateFullscreen, player } = await mountCamera();
  updateFullscreen(document.body);
  await wrapper.setProps({ visible: false });
  expect(exit).not.toHaveBeenCalled();
  expect(document.fullscreenElement).toBe(document.body);

  updateFullscreen(null);
  await wrapper.setProps({ visible: true });
  await flushPromises();
  let finish!: () => void;
  request.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await full().trigger('click');
  expect(request).toHaveBeenCalledOnce();
  await wrapper.setProps({ visible: false });
  updateFullscreen(wrapper.element);
  finish();
  await flushPromises();
  expect(exit).toHaveBeenCalledOnce();
  expect(document.fullscreenElement).toBeNull();
  expect(wrapper.find('aside > button').exists()).toBe(false);
  expect(wrapper.get('video').attributes('src')).toBeUndefined();
  expect(player.start).not.toHaveBeenCalled();
});

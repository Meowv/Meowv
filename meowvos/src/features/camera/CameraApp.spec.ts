import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { ApiError, meowvOSApi } from '@/core/api';
import CameraApp from './CameraApp.vue';
import CameraTitleActions from './CameraTitleActions.vue';
import { WINDOW_COMMAND_BIND, type WindowCommandProvider } from '@/shared/windows/commands';

const { makePlayer, useAuth } = vi.hoisted(() => ({
  makePlayer: vi.fn(),
  useAuth: vi.fn(),
}));
vi.mock('./playback', async (load) => ({
  ...(await load<typeof import('./playback')>()),
  playback: makePlayer,
}));
vi.mock('@/features/account', () => ({
  useAuthStore: useAuth,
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
async function mountCamera(
  width?: number,
  commandHost?: { frame: HTMLElement; bind: (provider: WindowCommandProvider) => () => void },
) {
  if (width !== undefined)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const auth = reactive({
    userId: 'test' as string | null,
    isVerified: true,
    sessionGeneration: 1,
  });
  useAuth.mockReturnValue(auth);
  const access = vi.spyOn(meowvOSApi.camera, 'access').mockResolvedValue({
    authorized: true,
    serviceAvailable: true,
    status: 'authorized',
  });
  const list = vi.spyOn(meowvOSApi.camera, 'devices').mockResolvedValue(devices);
  const player = { start: vi.fn(), stop: vi.fn(), move: vi.fn() };
  makePlayer.mockImplementation((_, __, update) => {
    player.start.mockImplementation(async () => update('playing', true));
    return player;
  });
  const wrapper = mount(CameraApp, {
    attachTo: commandHost?.frame ?? document.body,
    props: { visible: true, login: vi.fn() },
    global: { provide: commandHost ? { [WINDOW_COMMAND_BIND]: commandHost.bind } : {} },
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
  const toggle = wrapper.find('main header button');
  const full = () => wrapper.get('footer button[title*="视频全屏"]');
  return { wrapper, toggle, full, request, exit, updateFullscreen, player, auth, access, list };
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

it('普通窗口重选相同设备不终止或重新创建播放', async () => {
  const { wrapper, player } = await mountCamera();
  await wrapper.get('.viewport button').trigger('click');
  const video = wrapper.get('video').element;
  await wrapper.get('aside [aria-pressed="true"]').trigger('click');
  expect(wrapper.get('.video-status').text()).toBe('正在播放');
  expect(player.stop).not.toHaveBeenCalled();
  expect(player.start).toHaveBeenCalledOnce();
  expect(wrapper.get('video').element).toBe(video);

  await wrapper.get('aside > button:last-child').trigger('click');
  expect(player.stop).toHaveBeenCalledOnce();
  expect(player.start).toHaveBeenCalledOnce();
  expect(wrapper.get('main header b').text()).toBe('楼道');
});

it('刷新设备不中断播放，按指纹恢复选择并更新名称', async () => {
  const { wrapper, player, access, list } = await mountCamera();
  await wrapper.get('aside > button:last-child').trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  const video = wrapper.get('video').element;
  let giveAccess!: (value: Awaited<ReturnType<typeof meowvOSApi.camera.access>>) => void;
  access.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        giveAccess = resolve;
      }),
  );
  list.mockResolvedValueOnce([devices[0], { ...devices[1], displayName: '改名后的楼道' }]);
  const refresh = wrapper.get('button[aria-label="刷新设备"]').element as HTMLButtonElement;
  // 即使 DOM 尚未更新，重复点击也不能发起第二次刷新。
  refresh.click();
  refresh.click();
  await flushPromises();
  expect(access).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledOnce();
  expect(wrapper.find('video').exists()).toBe(true);
  expect(wrapper.text()).not.toContain('正在检查权限');
  expect(wrapper.get('.video-status').text()).toBe('正在播放');
  expect(player.stop).not.toHaveBeenCalled();

  giveAccess({ authorized: true, serviceAvailable: true, status: 'authorized' });
  await flushPromises();
  expect(list).toHaveBeenCalledTimes(2);
  expect(wrapper.get('aside [aria-pressed="true"]').text()).toContain('改名后的楼道');
  expect(wrapper.find('main [role="status"]').exists()).toBe(false);
  expect(wrapper.get('.video-status').text()).toBe('正在播放');
  expect(wrapper.get('video').element).toBe(video);
  expect(player.stop).not.toHaveBeenCalled();
  expect(player.start).toHaveBeenCalledOnce();
});

it('刷新设备失败但权限仍有效时不中断播放', async () => {
  const { wrapper, player, list } = await mountCamera();
  await wrapper.get('.viewport button').trigger('click');
  list.mockRejectedValueOnce(new ApiError('unavailable', 503));
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(player.stop).not.toHaveBeenCalled();
  expect(wrapper.get('.video-status').text()).toBe('正在播放');
  expect(wrapper.get('.video-notice').text()).toBe('摄像头服务暂不可用');
  expect(wrapper.find('aside > button').exists()).toBe(true);
});

it('刷新期间切换设备不会被迟到结果改回原设备', async () => {
  const { wrapper, player, list } = await mountCamera();
  await wrapper.get('.viewport button').trigger('click');
  let finish!: (value: typeof devices) => void;
  list.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  await wrapper.get('aside > button:last-child').trigger('click');
  expect(player.stop).toHaveBeenCalledOnce();
  expect(wrapper.get('main header b').text()).toBe('楼道');
  finish([devices[0], devices[1]]);
  await flushPromises();
  expect(wrapper.get('main header b').text()).toBe('楼道');
  expect(wrapper.get('aside [aria-pressed="true"]').text()).toContain('楼道');
  expect(player.stop).toHaveBeenCalledOnce();
});

it('刷新后不再有原设备时保留列表并要求另选，不默认跳到首台', async () => {
  const { wrapper, player, list } = await mountCamera();
  await wrapper.get('aside > button:last-child').trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  list.mockResolvedValueOnce([devices[0]]);
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(wrapper.find('aside [aria-pressed="true"]').exists()).toBe(false);
  expect(wrapper.get('main [role="status"]').text()).toContain('原设备已不在列表');
  expect(wrapper.get('.viewport button').text()).toBe('请选择设备');
  expect(wrapper.get('.viewport button').element.hasAttribute('disabled')).toBe(true);
  await wrapper.get('aside > button').trigger('click');
  expect(wrapper.find('main [role="status"]').exists()).toBe(false);
  expect(wrapper.get('.viewport button').element.hasAttribute('disabled')).toBe(false);
  expect(player.start).toHaveBeenCalledOnce();
});

it('仍存在但离线的设备继续选中，不能手动播放', async () => {
  const { wrapper, player, list } = await mountCamera();
  await wrapper.get('aside > button:last-child').trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  list.mockResolvedValueOnce([devices[0], { ...devices[1], isOnline: false }]);
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(wrapper.get('aside [aria-pressed="true"]').text()).toContain('楼道');
  expect(wrapper.get('aside [aria-pressed="true"]').text()).toContain('离线');
  expect(wrapper.get('.viewport button').text()).toBe('设备离线');
  expect(wrapper.get('.viewport').text()).toContain('刷新设备');
  expect(wrapper.get('.viewport button').element.hasAttribute('disabled')).toBe(true);
  expect(player.start).toHaveBeenCalledOnce();
});

it('刷新鉴权被拒绝或目录读取失败时不恢复上一次选择', async () => {
  const { wrapper, player, access, list } = await mountCamera();
  await wrapper.get('.viewport button').trigger('click');
  access.mockResolvedValueOnce({ authorized: false, serviceAvailable: true, status: 'forbidden' });
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(wrapper.find('aside > button').exists()).toBe(false);
  expect(wrapper.text()).toContain('尚未获得摄像头观看权限');
  expect(list).toHaveBeenCalledOnce();

  list.mockRejectedValueOnce(new ApiError('unavailable', 503));
  await wrapper.get('.gate button').trigger('click');
  await flushPromises();
  expect(wrapper.text()).toContain('摄像头服务暂不可用');
  expect(wrapper.find('aside > button').exists()).toBe(false);
  expect(player.start).toHaveBeenCalledOnce();
});

it('旧账号的迟到列表不能覆盖新会话或恢复上一个账号的设备', async () => {
  const { wrapper, player, auth, list } = await mountCamera();
  await wrapper.get('aside > button:last-child').trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  let oldResult!: (value: typeof devices) => void;
  list.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        oldResult = resolve;
      }),
  );
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(player.stop).not.toHaveBeenCalled();

  list.mockResolvedValueOnce([{ ...devices[0], displayName: '新会话的设备' }]);
  auth.userId = 'other-test-user';
  await flushPromises();
  expect(list.mock.calls[1][0].aborted).toBe(true);
  expect(wrapper.get('aside > button').text()).toContain('新会话的设备');
  oldResult(devices);
  await flushPromises();
  expect(wrapper.get('aside > button').text()).toContain('新会话的设备');
  expect(wrapper.get('.video-status').text()).toBe('已停止');
  expect(player.start).toHaveBeenCalledOnce();
});

it('同账号授权代次变化也立即释放当前预览，不能沿用旧选择', async () => {
  const { wrapper, player, auth } = await mountCamera();
  await wrapper.get('aside > button:last-child').trigger('click');
  await wrapper.get('.viewport button').trigger('click');
  auth.sessionGeneration++;
  await flushPromises();
  expect(player.stop).toHaveBeenCalledOnce();
  expect(wrapper.get('aside [aria-pressed="true"]').text()).toContain('入口');
  expect(wrapper.get('.video-status').text()).toBe('已停止');
  expect(player.start).toHaveBeenCalledOnce();
});

it.each([390, 690])('在 %ipx 中全宽保留同一 video，设备抽屉可退回而不停止预览', async (width) => {
  const { wrapper, toggle, player, request, exit } = await mountCamera(width);
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(toggle.attributes('aria-label')).toBe('显示设备');
  expect(wrapper.get('main').element.hasAttribute('inert')).toBe(false);
  const video = wrapper.get('video').element;
  const start = wrapper.get('.preview-action');
  expect(start.text()).toBe('开始预览');
  expect(
    wrapper.findAll('button').filter((button) => button.text().includes('开始预览')),
  ).toHaveLength(1);
  await start.trigger('click');
  await toggle.trigger('click');
  expect(wrapper.get('aside').classes()).toContain('device-drawer');
  expect(document.activeElement).toBe(wrapper.get('.drawer-close').element);
  expect(wrapper.get('main').element.hasAttribute('inert')).toBe(true);
  const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  wrapper.get('.drawer-close').element.dispatchEvent(key);
  await flushPromises();
  expect(key.defaultPrevented).toBe(true);
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(document.activeElement).toBe(toggle.element);
  expect(wrapper.get('main').element.hasAttribute('inert')).toBe(false);
  expect(wrapper.get('video').element).toBe(video);
  expect(player.start).toHaveBeenCalledOnce();
  expect(player.stop).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  expect(exit).not.toHaveBeenCalled();
});
it('只有播放时可展开云台：方向键继续调用原操作，Esc 只收控制层', async () => {
  const { wrapper, player, exit } = await mountCamera(691);
  expect(wrapper.find('aside').exists()).toBe(true);
  const toggle = wrapper.get('button[aria-label="云台控制"]');
  expect(toggle.attributes('disabled')).toBeDefined();
  await wrapper.get('.preview-action').trigger('click');
  await toggle.trigger('click');
  const panel = wrapper.get('.ptz-panel');
  expect(toggle.attributes('aria-controls')).toBe(panel.attributes('id'));
  const left = panel.get('button[aria-label="云台向左"]');
  expect(document.activeElement).toBe(left.element);
  await left.trigger('click');
  expect(player.move).toHaveBeenCalledWith('left');
  const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  left.element.dispatchEvent(key);
  await flushPromises();
  expect(key.defaultPrevented).toBe(true);
  expect(wrapper.find('.ptz-panel').exists()).toBe(false);
  expect(document.activeElement).toBe(toggle.element);
  expect(player.stop).not.toHaveBeenCalled();
  expect(exit).not.toHaveBeenCalled();
});
it('无授权用锁、设备为空不是权限失败，无须匹配翻译结尾决定重试', async () => {
  const { wrapper, access, list } = await mountCamera();
  list.mockResolvedValueOnce([]);
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('.gate [data-kind="empty"]').text()).toContain('暂无可用设备');
  expect(wrapper.get('.gate button').text()).toBe('刷新设备');
  access.mockResolvedValueOnce({ authorized: false, serviceAvailable: true, status: 'forbidden' });
  await wrapper.get('.gate button').trigger('click');
  await flushPromises();
  expect(wrapper.get('.gate [data-kind="error"]').text()).toContain('尚未获得摄像头观看权限');
  expect(wrapper.find('video').exists()).toBe(false);
});

it('抽屉内键盘刷新设备不关闭抽屉，焦点留在刷新按钮', async () => {
  const { wrapper, toggle } = await mountCamera(480);
  await toggle.trigger('click');
  const refresh = wrapper.get('button[aria-label="刷新设备"]');
  (refresh.element as HTMLButtonElement).focus();
  await refresh.trigger('click');
  await flushPromises();
  expect(wrapper.find('aside').exists()).toBe(true);
  expect(document.activeElement).toBe(refresh.element);
});

it('抽屉内刷新鉴权失效时关闭抽屉并把焦点交给入口操作', async () => {
  const { wrapper, toggle, access } = await mountCamera(480);
  await toggle.trigger('click');
  const refresh = wrapper.get('button[aria-label="刷新设备"]');
  (refresh.element as HTMLButtonElement).focus();
  access.mockResolvedValueOnce({ authorized: false, serviceAvailable: true, status: 'forbidden' });
  await refresh.trigger('click');
  await flushPromises();
  expect(wrapper.find('aside').exists()).toBe(false);
  const action = wrapper.get('.gate button');
  expect(action.text()).toBe('重新检查');
  expect(document.activeElement).toBe(action.element);
});

it('连接中预览区只保留加载图标，状态只显示一处', async () => {
  const { wrapper } = await mountCamera();
  makePlayer.mockImplementationOnce((_, __, update) => {
    update('preparing', false);
    return { start: vi.fn(), stop: vi.fn(), move: vi.fn() };
  });
  await wrapper.get('.viewport button').trigger('click');
  const state = wrapper.get('.preview-state');
  expect(state.find('svg').exists()).toBe(true);
  expect(state.text()).toBe('');
  expect(wrapper.get('.video-status').text()).toBe('正在准备');
  expect(wrapper.findAll('.video-status')).toHaveLength(1);
  expect(wrapper.find('.footer-status').exists()).toBe(false);
});

it('标题栏右侧显示状态并触发刷新', async () => {
  const { wrapper, access, list } = await mountCamera();
  const actions = mount(CameraTitleActions);
  cleanup.push(() => actions.unmount());
  const status = () => actions.get('[role="status"]');
  expect(status().text()).toBe('已停止');
  expect(status().attributes('data-phase')).toBe('idle');
  await wrapper.get('.viewport button').trigger('click');
  expect(status().text()).toBe('正在播放');
  expect(status().attributes('data-phase')).toBe('playing');

  let giveAccess!: (value: Awaited<ReturnType<typeof meowvOSApi.camera.access>>) => void;
  access.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        giveAccess = resolve;
      }),
  );
  list.mockResolvedValueOnce([devices[0]]);
  const refresh = actions.get('[data-camera-refresh]');
  await refresh.trigger('click');
  expect(refresh.attributes('aria-busy')).toBe('true');
  expect(refresh.attributes('disabled')).toBeDefined();
  giveAccess({ authorized: true, serviceAvailable: true, status: 'authorized' });
  await flushPromises();
  expect(list).toHaveBeenCalledTimes(2);
  expect(refresh.attributes('disabled')).toBeUndefined();
  expect(status().text()).toBe('正在播放');
});

it('设备列表只显示名称和型号，不显示在线文字、勾选和图标', async () => {
  const { wrapper } = await mountCamera();
  const row = wrapper.get('aside > button');
  expect(row.text()).toBe('入口测试');
  expect(row.findAll('svg')).toHaveLength(0);
  expect(wrapper.get('aside').text()).not.toContain('在线');
});

it('从顶栏命令打开窄窗抽屉后，Esc 回到真实标题按钮而非不存在的局部视频按钮', async () => {
  const frame = document.createElement('div');
  frame.dataset.windowFrame = '';
  const title = document.createElement('button');
  title.dataset.windowCommand = 'view.toggle-devices';
  frame.append(title);
  document.body.append(frame);
  cleanup.push(() => frame.remove());
  let provider!: WindowCommandProvider;
  const { wrapper } = await mountCamera(390, {
    frame,
    bind(state) {
      provider = state;
      return () => {};
    },
  });
  expect(wrapper.find('main header button').exists()).toBe(false);
  expect(provider.title?.()).toBe('入口');
  const entry = provider.entries().find((command) => command.id === title.dataset.windowCommand)!;
  expect(entry.placement).toBe('leading');
  await entry.invoke('menu');
  await flushPromises();
  const close = wrapper.get('.drawer-close');
  expect(document.activeElement).toBe(close.element);
  const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  close.element.dispatchEvent(key);
  await flushPromises();
  expect(key.defaultPrevented).toBe(true);
  expect(wrapper.find('aside').exists()).toBe(false);
  expect(document.activeElement).toBe(title);
});

it('会话失效引导重新登录，不循环刷新设备', async () => {
  const { wrapper, access, list } = await mountCamera();
  access.mockResolvedValueOnce({ authorized: false, serviceAvailable: true, status: 'anonymous' });
  await wrapper.get('button[aria-label="刷新设备"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('.gate button').text()).toBe('重新登录');
  await wrapper.get('.gate button').trigger('click');
  expect(wrapper.props('login')).toHaveBeenCalledOnce();
  expect(list).toHaveBeenCalledOnce();
});

it('在原有状态栏显示当前协议，不因实时切换重建窗口', async () => {
  const { wrapper, player } = await mountCamera();
  const actions = mount(CameraTitleActions);
  cleanup.push(() => actions.unmount());
  const titleStatus = () => actions.get('[role="status"]');
  let setTransport!: (transport: 'webrtc' | 'hls') => void;
  let update!: (phase: 'playing' | 'preparing', audio: boolean) => void;
  makePlayer.mockImplementation((_video, _id, onUpdate, onTransport) => {
    setTransport = onTransport;
    update = onUpdate;
    player.start.mockImplementation(async () => {
      setTransport('webrtc');
      update('playing', true);
    });
    return player;
  });
  await wrapper.get('.viewport button').trigger('click');
  const video = wrapper.get('video').element;
  expect(wrapper.get('.video-status').text()).toBe('实时播放');
  expect(titleStatus().text()).toBe('实时播放');
  setTransport('hls');
  update('preparing', false);
  await flushPromises();
  expect(wrapper.get('.video-status').text()).toBe('正在准备');
  expect(titleStatus().text()).toBe('正在准备');
  update('playing', false);
  await flushPromises();
  expect(wrapper.get('.video-status').text()).toBe('兼容播放');
  expect(titleStatus().text()).toBe('兼容播放');
  expect(wrapper.get('video').element).toBe(video);
  expect(wrapper.get('button[aria-label="开启声音"]').attributes('disabled')).toBeDefined();
  await wrapper.get('.stop-action').trigger('click');
  expect(wrapper.get('.video-status').text()).toBe('已停止');
  expect(titleStatus().text()).toBe('已停止');
});

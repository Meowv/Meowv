import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount, enableAutoUnmount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { defaultT } from '@/i18n';
import { useAuthStore } from '@/features/account';
import { meowvOSApi } from '@/core/api';
import { cameraFeature, claimCameraPreview, releaseCameraPreview } from '@/features/camera';
import CameraWidget from './CameraWidget.vue';
import { cameraDefinition } from './definition';

const props = {
  item: { id: 'camera-test', title: '摄像头', type: 'widget', widgetType: 'camera' },
  size: 'large',
  language: 'zh',
  t: defaultT,
} as const;
const api = meowvOSApi.camera;
const online = {
  deviceFingerprint: '012345abcdef',
  displayName: '客厅',
  model: 'test',
  isOnline: true,
};
enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

function setup() {
  const pinia = createPinia();
  const auth = useAuthStore(pinia);
  auth.$patch({ profile: { id: 'test' }, status: 'authenticated' });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const access = vi
    .spyOn(api, 'access')
    .mockResolvedValue({ status: 'authorized', authorized: true, serviceAvailable: true });
  const devices = vi
    .spyOn(api, 'devices')
    .mockResolvedValue([{ ...online, isOnline: false, deviceFingerprint: '012345abcde0' }, online]);
  const release = vi.fn(async () => {});
  const start = vi.spyOn(api, 'start').mockResolvedValue({
    initial: { status: 'ready', audioAvailable: true },
    release,
    playlist: '',
    status: vi.fn(),
    fastHlsEnabled: false,
  } as Awaited<ReturnType<typeof api.start>>);
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  const card = () => mount(CameraWidget, { props, global: { plugins: [pinia] } });
  const view = card();
  return { pinia, auth, access, devices, release, start, view, card };
}
it('图库预览不连接、不打开应用，布局不保存设备信息', async () => {
  const access = vi.spyOn(api, 'access');
  const view = mount(CameraWidget, { props: { ...props, preview: true } });
  await view.get('.toggle').trigger('click');
  expect(view.find('header button').exists()).toBe(false);
  expect(view.emitted('open-app')).toBeUndefined();
  expect(access).not.toHaveBeenCalled();
  expect(cameraDefinition.config.normalize?.({ widgetType: 'camera', ...online })).toEqual({
    widgetType: 'camera',
  });
});
it.each(['close', 'stop', 'minimize', 'removed', 'account'])(
  '原视频与声音状态在卡片与应用间移交：%s',
  async (mode) => {
    const { pinia, view, access, release, start, auth } = setup();
    const loaded = await cameraFeature.windows![0].load();
    const App = 'default' in loaded ? loaded.default : loaded;
    expect(access).not.toHaveBeenCalled();
    await view.get('.toggle').trigger('click');
    await flushPromises();
    expect(start).toHaveBeenCalledWith(online.deviceFingerprint);
    const video = view.get('video');
    await video.trigger('playing');
    expect(video.element.muted).toBe(true);
    expect(view.find('[aria-label="停止"]').exists()).toBe(false);
    expect(view.get('.sound').attributes('aria-pressed')).toBe('false');
    await view.get('[aria-label="开启声音"]').trigger('click');
    expect(view.emitted('open-app')).toBeUndefined();
    expect(video.element.muted).toBe(false);
    expect(view.get('.sound').attributes('aria-pressed')).toBe('true');
    await view.get('.open-video').trigger('click');
    const [id, previewKey] = view.emitted<[string, string]>('open-app')![0];
    expect(id).toBe('camera');
    expect(release).not.toHaveBeenCalled();
    if (mode === 'account') auth.sessionGeneration++;
    const app = mount(App, {
      props: { visible: true, previewKey, login: vi.fn() },
      global: { plugins: [pinia] },
    });
    await flushPromises();
    if (mode === 'account') {
      expect(app.get('video').element).not.toBe(video.element);
      expect(release).toHaveBeenCalledOnce();
      expect(start).toHaveBeenCalledOnce();
      return;
    }
    expect(app.get('video').element).toBe(video.element);
    expect(app.get('video').element.muted).toBe(false);
    expect(app.get('.viewport').classes()).toContain('live');
    expect(start).toHaveBeenCalledOnce();
    expect(access).toHaveBeenCalledOnce();
    if (mode === 'removed') {
      view.unmount();
      app.unmount();
      expect(release).toHaveBeenCalledOnce();
      return;
    }
    if (mode === 'stop') await app.get('[aria-label="停止"]').trigger('click');
    if (mode === 'minimize') await app.setProps({ visible: false });
    else app.unmount();
    await flushPromises();
    if (mode === 'stop') {
      expect(view.find('.open-video').exists()).toBe(false);
    } else {
      expect(view.get('video').element).toBe(video.element);
      expect(view.get('video').element.muted).toBe(false);
      expect(view.get('.camera-card').classes()).toContain('live');
      expect(release).not.toHaveBeenCalled();
      view.unmount();
    }
    expect(start).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  },
);
it('连接时只显示提示，切换账号后忽略迟到的设备列表，权限不足时不请求设备', async () => {
  const { view, access, devices, start } = setup();
  let resolve!: (value: (typeof online)[]) => void;
  devices.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  await view.get('.toggle').trigger('click');
  await flushPromises();
  expect(view.get('[role="status"]').text()).toBe('正在连接...');
  expect(view.find('button').exists()).toBe(false);
  useAuthStore().sessionGeneration++;
  resolve([online]);
  await flushPromises();
  access.mockResolvedValueOnce({ status: 'forbidden', authorized: false, serviceAvailable: true });
  await view.get('.toggle').trigger('click');
  await flushPromises();
  expect(view.text()).toContain('暂无观看权限');
  expect(devices).toHaveBeenCalledOnce();
  expect(start).not.toHaveBeenCalled();
});
it('多卡片只保留一路，账号变化释放；应用播放优先', async () => {
  const { view, card, auth, release, start } = setup();
  const second = card();
  for (const item of [view, second]) {
    await item.get('.toggle').trigger('click');
    await flushPromises();
  }
  expect(release).toHaveBeenCalledOnce();
  auth.sessionGeneration++;
  expect(release).toHaveBeenCalledTimes(2);
  const stop = vi.fn();
  claimCameraPreview('app', stop);
  try {
    await view.get('.toggle').trigger('click');
    expect(stop).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    releaseCameraPreview(stop);
  }
});

it('复用原视频帧绘制低分辨率背景，停播移除画布', async () => {
  const { view, start } = setup();
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  await view.get('.toggle').trigger('click');
  await flushPromises();
  const video = view.get('video');
  Object.defineProperties(video.element, {
    videoWidth: { value: 1920 },
    videoHeight: { value: 1080 },
    readyState: { value: 4 },
  });
  await video.trigger('playing');
  expect(drawImage).toHaveBeenCalledWith(video.element, 0, 0, 96, 54);
  await video.trigger('timeupdate');
  expect(drawImage).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledOnce();
  useAuthStore().sessionGeneration++;
  await flushPromises();
  expect(view.find('canvas').exists()).toBe(false);
});

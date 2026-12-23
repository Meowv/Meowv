import { afterEach, it, vi, expect } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { cameraTicket } from '@/core/api/endpoints';
import { meowvOSApi, ApiError } from '@/core/api';
import { playback } from './playback';
import CameraApp from './CameraApp.vue';

const auth = vi.hoisted(() => ({ userId: 'a' as string | null, isVerified: true }));
vi.mock('@/features/account', () => ({ useAuthStore: () => auth }));
const api = meowvOSApi.camera;
const id = '012345abcdef';
const base = location.origin + '/api/v1';
const path = '/api/v1/camera/playback-sessions/pt_' + 'a'.repeat(43);
const dto = {
  status: 'ready' as const,
  statusUrl: path + '/status',
  playlistUrl: path + '/master.m3u8',
  audioAvailable: true,
};
const fake = () => ({ ...cameraTicket(dto, base), release: vi.fn(async () => {}) });
function mockVideo() {
  const v = document.createElement('video');
  vi.spyOn(v, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(v, 'play').mockResolvedValue();
  vi.spyOn(v, 'pause').mockImplementation(() => {});
  vi.spyOn(v, 'load').mockImplementation(() => {});
  return v;
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  auth.userId = 'a';
});
it('requires one exact same-origin ticket and status pair', () => {
  expect(cameraTicket(dto, base).playlist).toBe(location.origin + dto.playlistUrl);
  for (const playlistUrl of [
    'https://invalid.example' + dto.playlistUrl,
    dto.playlistUrl + '?a',
    path + '/../master.m3u8',
    'javascript:void(0)',
  ]) {
    expect(() => cameraTicket({ ...dto, playlistUrl }, base)).toThrow();
  }
  expect(() =>
    cameraTicket({ ...dto, statusUrl: path.replace('pt_a', 'pt_b') + '/status' }, base),
  ).toThrow();
  expect(() => cameraTicket({ ...dto, audioAvailable: null as never }, base)).toThrow();
});
it('releases a late create after stop without attaching the playlist', async () => {
  const session = fake();
  vi.spyOn(api, 'start').mockResolvedValue(session);
  const v = mockVideo(),
    p = playback(v, id, vi.fn());
  const run = p.start();
  p.stop();
  await run;
  expect(session.release).toHaveBeenCalledOnce();
  expect(v.play).not.toHaveBeenCalled();
});
it('waits for ready, gates and throttles PTZ, releases once on failure', async () => {
  vi.useFakeTimers();
  const session = fake();
  session.initial.status = 'preparing';
  session.status = vi.fn().mockResolvedValue({ status: 'ready', audioAvailable: false });
  vi.spyOn(api, 'start').mockResolvedValue(session);
  const move = vi.spyOn(api, 'move').mockResolvedValue();
  const v = mockVideo(),
    update = vi.fn(),
    p = playback(v, id, update);
  const run = p.start();
  await p.move('up');
  expect(move).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1100);
  await run;
  expect(v.muted).toBe(true);
  v.dispatchEvent(new Event('playing'));
  expect(update).toHaveBeenCalledWith('playing', false);
  await p.move('up');
  await p.move('left');
  expect(move).toHaveBeenCalledOnce();
  v.dispatchEvent(new Event('error'));
  p.stop();
  expect(session.release).toHaveBeenCalledOnce();
  expect(v.hasAttribute('src')).toBe(false);
});
it('fails closed on forbidden access and clears device data on hide', async () => {
  const access = vi
    .spyOn(api, 'access')
    .mockResolvedValue({ authorized: false, serviceAvailable: true, status: 'forbidden' });
  const devices = vi
    .spyOn(api, 'devices')
    .mockResolvedValue([
      { deviceFingerprint: id, displayName: 'Mock', isOnline: true, model: 'test' },
    ]);
  const start = vi.spyOn(api, 'start').mockRejectedValue(new ApiError('', 403));
  const wrapper = mount(CameraApp, {
    props: { visible: true, login: vi.fn() },
    global: { plugins: [createPinia()] },
  });
  await flushPromises();
  expect(devices).not.toHaveBeenCalled();
  access.mockResolvedValue({ authorized: true, serviceAvailable: true, status: 'authorized' });
  await wrapper.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.text()).toContain('Mock');
  expect(start).not.toHaveBeenCalled();
  await wrapper.setProps({ visible: false });
  expect(wrapper.text()).not.toContain('Mock');
  wrapper.unmount();
});
it('stops polling when preparation expires', async () => {
  vi.useFakeTimers();
  const ticket = fake();
  ticket.initial.status = 'preparing';
  ticket.status = vi.fn().mockResolvedValue(ticket.initial);
  vi.spyOn(api, 'start').mockResolvedValue(ticket);
  const v = mockVideo(),
    p = playback(v, id, vi.fn());
  const run = p.start();
  await vi.advanceTimersByTimeAsync(50000);
  await run;
  expect(ticket.release).toHaveBeenCalledOnce();
  expect(v.play).not.toHaveBeenCalled();
});

it('does not extend a buffering deadline on repeated stall events', async () => {
  vi.useFakeTimers();
  const ticket = fake();
  vi.spyOn(api, 'start').mockResolvedValue(ticket);
  const v = mockVideo(),
    update = vi.fn(),
    p = playback(v, id, update);
  await p.start();
  v.dispatchEvent(new Event('playing'));
  v.dispatchEvent(new Event('waiting'));
  await vi.advanceTimersByTimeAsync(12000);
  v.dispatchEvent(new Event('stalled'));
  await vi.advanceTimersByTimeAsync(6001);
  expect(update).toHaveBeenLastCalledWith('error', false, expect.any(Error));
  expect(ticket.release).toHaveBeenCalledOnce();
  expect(api.start).toHaveBeenCalledOnce();
});

it('limits hls.js requests to this ticket and destroys the player immediately on 403', async () => {
  const recover = vi.fn();
  const destroy = vi.fn(),
    attachMedia = vi.fn(),
    loadSource = vi.fn();
  let setup!: (xhr: XMLHttpRequest, url: string) => void;
  let error!: (
    name: string,
    e: { fatal: boolean; type?: string; response: { code: number } },
  ) => void;
  vi.doMock('hls.js', () => ({
    default: class {
      static isSupported() {
        return true;
      }
      static Events = { ERROR: 'error' };
      static ErrorTypes = { MEDIA_ERROR: 'mediaError', NETWORK_ERROR: 'networkError' };
      recoverMediaError = recover;
      constructor(options: { xhrSetup: typeof setup }) {
        setup = options.xhrSetup;
      }
      destroy = destroy;
      attachMedia = attachMedia;
      loadSource = loadSource;
      on(_: string, handler: typeof error) {
        error = handler;
      }
    },
  }));
  try {
    const ticket = fake();
    vi.spyOn(api, 'start').mockResolvedValue(ticket);
    const v = mockVideo(),
      update = vi.fn(),
      p = playback(v, id, update);
    vi.mocked(v.canPlayType).mockReturnValue('');
    await p.start();
    expect(attachMedia).toHaveBeenCalledWith(v);
    expect(loadSource).toHaveBeenCalledWith(ticket.playlist);
    const xhr = new XMLHttpRequest();
    setup(xhr, new URL('segments/segment-00001.ts', ticket.playlist).href);
    expect(xhr.withCredentials).toBe(false);
    for (const url of [
      'https://invalid.example/video.ts',
      ticket.playlist + '?a',
      new URL('key', ticket.playlist).href,
    ])
      expect(() => setup(xhr, url)).toThrow('Invalid media path');
    error('error', { fatal: true, type: 'mediaError', response: { code: 0 } });
    expect(recover).toHaveBeenCalledOnce();
    expect(destroy).not.toHaveBeenCalled();
    error('error', { fatal: false, response: { code: 403 } });
    expect(update).toHaveBeenLastCalledWith(
      'error',
      false,
      expect.objectContaining({ status: 403 }),
    );
    p.stop();
    expect(ticket.release).toHaveBeenCalledOnce();
    expect(destroy).toHaveBeenCalledOnce();
  } finally {
    vi.doUnmock('hls.js');
  }
});

it('流结束只重建一次，释放旧会话，停止后不再连接', async () => {
  const first = fake(),
    second = fake();
  const start = vi.spyOn(api, 'start').mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const v = mockVideo(),
    update = vi.fn(),
    p = playback(v, id, update);
  await p.start();
  v.dispatchEvent(new Event('ended'));
  v.dispatchEvent(new Event('ended'));
  await flushPromises();
  expect(start).toHaveBeenCalledTimes(2);
  expect(first.release).toHaveBeenCalledOnce();
  v.dispatchEvent(new Event('ended'));
  await flushPromises();
  expect(second.release).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenLastCalledWith('error', false, expect.any(Error));
  p.stop();
});
it('用户停止时撤销排队中的自动恢复', async () => {
  const start = vi.spyOn(api, 'start').mockResolvedValue(fake());
  const v = mockVideo(),
    p = playback(v, id, vi.fn());
  await p.start();
  v.dispatchEvent(new Event('ended'));
  p.stop();
  await flushPromises();
  expect(start).toHaveBeenCalledOnce();
});

it('等待视频帧才标记播放，停止时撤销待处理的帧回调', async () => {
  vi.spyOn(api, 'start').mockResolvedValue(fake());
  const v = mockVideo();
  let frame!: VideoFrameRequestCallback;
  v.requestVideoFrameCallback = vi.fn((cb) => {
    frame = cb;
    return 7;
  });
  v.cancelVideoFrameCallback = vi.fn();
  const update = vi.fn(),
    p = playback(v, id, update);
  await p.start();
  v.dispatchEvent(new Event('playing'));
  expect(update).toHaveBeenLastCalledWith('loading', true);
  frame(1, {} as VideoFrameCallbackMetadata);
  expect(update).toHaveBeenLastCalledWith('playing', true);
  v.dispatchEvent(new Event('waiting'));
  v.dispatchEvent(new Event('playing'));
  p.stop();
  expect(v.cancelVideoFrameCallback).toHaveBeenCalledWith(7);
});

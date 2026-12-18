import { effectScope, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { meowvOSApi } from '@/core/api';
import { useChatAvatars } from './avatars';
it('retries transient avatar failures and cancels pending work on dispose', async () => {
  vi.useFakeTimers();
  const scope = effectScope();
  const avatar = vi
    .spyOn(meowvOSApi.chat, 'avatar')
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(new Blob([], { type: 'image/png' }));
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:avatar', revokeObjectURL: revoke });
  try {
    const profiles = ref(new Map([['a', { id: 'a', nickname: 'A', avatarRevision: 1 }]]));
    const urls = scope.run(() => useChatAvatars(profiles))!;
    await vi.advanceTimersByTimeAsync(1000);
    expect(urls.get('a')).toBe('blob:avatar');
    avatar.mockRejectedValue(new Error());
    profiles.value = new Map([['b', { id: 'b', nickname: 'B', avatarRevision: 1 }]]);
    await vi.advanceTimersByTimeAsync(0);
    scope.stop();
    await vi.runAllTimersAsync();
    expect(avatar).toHaveBeenCalledTimes(3);
    expect(revoke).toHaveBeenCalledWith('blob:avatar');
  } finally {
    scope.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});

import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { ApiError, meowvOSApi } from '@/core/api';
import type { UserProfile } from '@/core/api/types';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { readableError } from '@/core/shared/errors';
import { defaultT } from '@/i18n';

const IDENTITY_KEY = 'identity';

/** guest：无身份；checking：启动校验中；offline：有本地缓存身份但服务端未确认；authenticated：服务端已确认。 */
export type AuthStatus = 'guest' | 'checking' | 'offline' | 'authenticated';

export const useAuthStore = defineStore('auth', () => {
  const profile = ref<UserProfile | null>(null);
  const busy = ref(false);
  const lastError = ref<string | null>(null);
  const status = ref<AuthStatus>('guest');
  const userId = computed(() => profile.value?.id ?? null);
  /** 本地存在账户分区，可用于桌面读写；不等于服务端会话有效。 */
  const isAuthenticated = computed(() => profile.value !== null);
  /** 服务端已确认的会话，只有它可以作为联网能力与业务授权的依据。 */
  const isVerified = computed(() => status.value === 'authenticated');
  const sessionGeneration = ref(0);
  let storage: ScopedStorage;
  let eraseLocal: (id: string) => Promise<void>;
  let identityWrites = Promise.resolve();

  function bind(target: ScopedStorage, removeUserScope: (id: string) => Promise<void>): void {
    storage = target;
    eraseLocal = removeUserScope;
  }

  function saveIdentity(user: UserProfile | null): void {
    identityWrites = identityWrites
      .catch(() => {})
      .then(() => (user ? storage.setJson(IDENTITY_KEY, user) : storage.remove(IDENTITY_KEY)));
    void identityWrites.catch(() => {});
  }

  function setProfile(user: UserProfile | null): void {
    if (user?.id !== profile.value?.id) sessionGeneration.value++;
    profile.value = user;
    saveIdentity(user);
  }

  function clearSession(): void {
    status.value = 'guest';
    if (profile.value) setProfile(null);
  }

  async function hydrate(signal?: AbortSignal): Promise<void> {
    status.value = 'checking';
    const cached = await storage.getJson<UserProfile>(IDENTITY_KEY).catch(() => null);
    try {
      setProfile(await meowvOSApi.user.profile(signal));
      status.value = 'authenticated';
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        saveIdentity(null);
        setProfile(null);
        status.value = 'guest';
      } else if (cached?.id && cached.email) {
        // 断网时保留本地分区，但明确标记未验证，联网能力保持关闭。
        setProfile(cached);
        status.value = 'offline';
      } else {
        status.value = 'guest';
      }
    }
  }

  async function refreshProfile(): Promise<boolean> {
    if (!profile.value) return false;
    const generation = sessionGeneration.value;
    try {
      const user = await meowvOSApi.user.profile();
      if (generation !== sessionGeneration.value) return false;
      setProfile(user);
      status.value = 'authenticated';
      return true;
    } catch (error) {
      if (generation !== sessionGeneration.value) return false;
      // 断网时继续使用当前分区，但降级为未验证；服务端拒绝会话时由 API 客户端清除身份。
      if (error instanceof ApiError && error.status === 401) clearSession();
      else if (profile.value) status.value = 'offline';
      return false;
    }
  }

  async function run<T>(operation: () => Promise<T>): Promise<T | null> {
    if (busy.value) return null;
    const generation = sessionGeneration.value;
    busy.value = true;
    lastError.value = null;
    try {
      const result = await operation();
      return generation === sessionGeneration.value ? result : null;
    } catch (error) {
      if (generation === sessionGeneration.value) lastError.value = readableError(error, defaultT);
      return null;
    } finally {
      busy.value = false;
    }
  }

  function requestCode(email: string) {
    return run(() => meowvOSApi.auth.challenge(email));
  }

  async function signIn(challengeId: string, code: string): Promise<boolean> {
    const user = await run(() => meowvOSApi.auth.verify(challengeId, code));
    if (!user) return false;
    setProfile(user);
    status.value = 'authenticated';
    return true;
  }

  async function signOut(): Promise<boolean> {
    const ok = await run(async () => {
      await meowvOSApi.auth.logout();
      return true;
    });
    if (!ok) return !isAuthenticated.value;
    clearSession();
    return true;
  }

  async function changeAvatar(file?: File): Promise<boolean> {
    return (
      (await run(async () => {
        if (file) await meowvOSApi.user.uploadAvatar(file);
        else await meowvOSApi.user.removeAvatar();
        await refreshProfile();
        return true;
      })) === true
    );
  }

  function requestDeletionCode() {
    return run(() => meowvOSApi.user.deletionChallenge());
  }

  async function deleteAccount(challengeId: string, code: string): Promise<boolean> {
    const id = userId.value;
    if (!id) return false;
    const deleted = await run(async () => {
      await meowvOSApi.user.deleteAccount(challengeId, code);
      return true;
    });
    if (!deleted) return false;
    clearSession();
    await eraseLocal(id).catch((error) => {
      lastError.value = readableError(error, defaultT);
    });
    return true;
  }

  return {
    profile,
    busy,
    lastError,
    status,
    userId,
    isAuthenticated,
    isVerified,
    sessionGeneration,
    bind,
    hydrate,
    clearSession,
    refreshProfile,
    requestCode,
    signIn,
    signOut,
    changeAvatar,
    requestDeletionCode,
    deleteAccount,
  };
});

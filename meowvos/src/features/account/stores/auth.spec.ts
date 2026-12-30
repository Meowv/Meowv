import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ApiClient, setApiClient } from '@/core/api';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import type { AsyncStorage } from '@/core/storage/storage';
import { useAuthStore } from './auth';

const profile = {
  id: 'account-a',
  email: 'a@example.test',
  avatarRevision: 1,
  hasCustomAvatar: false,
};

function memoryStorage(): AsyncStorage {
  const data = new Map<string, string>();
  return {
    kind: 'memory',
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value) {
      data.set(key, value);
    },
    async remove(key) {
      data.delete(key);
    },
    async keys(prefix) {
      return [...data.keys()].filter((key) => !prefix || key.startsWith(prefix));
    },
  };
}

function bind(store = useAuthStore()): void {
  store.bind(
    new ScopedStorage(memoryStorage(), { serverOrigin: 'https://example.test', userId: null }),
    async () => {},
  );
}

function useApi(fetchImpl: typeof fetch): void {
  setApiClient(new ApiClient({ baseUrl: '/api/v1', fetchImpl }));
}

beforeEach(() => {
  setActivePinia(createPinia());
});

afterEach(() => {
  setApiClient(null);
  vi.unstubAllGlobals();
});

it('marks the session as verified when the server confirms the profile', async () => {
  const auth = useAuthStore();
  bind(auth);
  useApi(async () => Response.json(profile));

  await auth.hydrate();

  expect(auth.status).toBe('authenticated');
  expect(auth.isVerified).toBe(true);
  expect(auth.isAuthenticated).toBe(true);
  expect(auth.userId).toBe('account-a');
});

it('clears the cached identity when the server rejects the session', async () => {
  const auth = useAuthStore();
  bind(auth);
  useApi(async () =>
    Response.json({ title: 'Unauthorized', status: 401, code: 'unauthorized' }, { status: 401 }),
  );

  await auth.hydrate();

  expect(auth.status).toBe('guest');
  expect(auth.isAuthenticated).toBe(false);
  expect(auth.profile).toBeNull();
});

it('keeps a cached identity offline without granting verified status', async () => {
  const auth = useAuthStore();
  const storage = new ScopedStorage(memoryStorage(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  await storage.setJson('identity', profile);
  auth.bind(storage, async () => {});
  useApi(async () => {
    throw new TypeError('Failed to fetch');
  });

  await auth.hydrate();

  expect(auth.status).toBe('offline');
  expect(auth.isAuthenticated).toBe(true);
  expect(auth.isVerified).toBe(false);
  expect(auth.userId).toBe('account-a');
});

it('downgrades to offline when a refresh fails without clearing the account', async () => {
  const auth = useAuthStore();
  bind(auth);
  useApi(async () => Response.json(profile));
  await auth.hydrate();
  expect(auth.isVerified).toBe(true);

  useApi(async () => {
    throw new TypeError('Failed to fetch');
  });
  expect(await auth.refreshProfile()).toBe(false);

  expect(auth.status).toBe('offline');
  expect(auth.isAuthenticated).toBe(true);
  expect(auth.userId).toBe('account-a');
});

it('verifies the session after signing in', async () => {
  const auth = useAuthStore();
  bind(auth);
  useApi(async () => Response.json(profile));

  expect(await auth.signIn('challenge', '123456')).toBe(true);
  expect(auth.status).toBe('authenticated');
  expect(auth.isVerified).toBe(true);
});

it('returns to guest after signing out', async () => {
  const auth = useAuthStore();
  bind(auth);
  useApi(async () => Response.json(profile));
  await auth.hydrate();

  useApi(async () => new Response(null, { status: 204 }));
  expect(await auth.signOut()).toBe(true);

  expect(auth.status).toBe('guest');
  expect(auth.isAuthenticated).toBe(false);
});

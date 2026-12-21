import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { WidgetConfig } from '@/domain/widget';
import { reactive } from 'vue';

export interface Poem {
  id: string;
  content: string;
  matchTags: string[];
  origin: {
    title: string;
    author: string;
    dynasty: string;
    content: string[];
    translate?: string[];
  };
}
export type Refresh = NonNullable<WidgetConfig<'poetry'>['refresh']>;
export const sample: Poem = {
  id: 'mountain-evening',
  content: '明月松间照，清泉石上流。',
  matchTags: ['月', '山'],
  origin: {
    title: '山居秋暝',
    author: '王维',
    dynasty: '唐',
    content: [
      '空山新雨后，天气晚来秋。',
      '明月松间照，清泉石上流。',
      '竹喧归浣女，莲动下渔舟。',
      '随意春芳歇，王孙自可留。',
    ],
  },
};
export const landscapeSample: Poem = {
  id: 'zhongnan',
  content: '行到水穷处，坐看云起时。',
  matchTags: ['山'],
  origin: {
    title: '终南别业',
    author: '王维',
    dynasty: '唐',
    content: [
      '中岁颇好道，晚家南山陲。',
      '兴来每独往，胜事空自知。',
      '行到水穷处，坐看云起时。',
      '偶然值林叟，谈笑无还期。',
    ],
  },
};

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 4096;
}
function lines(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 512 && value.every(text);
}
// 只接收显示所需字段，不缓存响应中的 IP、推荐历史等信息。
export function readPoem(value: unknown): Poem | undefined {
  if (!value || typeof value !== 'object') return;
  const { id, content, origin, matchTags } = value as Partial<Poem>;
  if (
    !text(id) ||
    !text(content) ||
    !origin ||
    !text(origin.title) ||
    !text(origin.author) ||
    !text(origin.dynasty) ||
    !lines(origin.content) ||
    !origin.content.length
  )
    return;
  const { title, author, dynasty, translate } = origin;
  return {
    id,
    content,
    matchTags: lines(matchTags) ? matchTags : [],
    origin: {
      title,
      author,
      dynasty,
      content: origin.content,
      translate: lines(translate) ? translate : undefined,
    },
  };
}

export function bucket(timestamp: number, mode: Refresh, timeZone?: string): string {
  if (mode === 'manual') return 'manual';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23',
    hour: '2-digit',
  }).formatToParts(timestamp);
  const part = (key: string) => parts.find((p) => p.type === key)?.value;
  const day = part('year') + '-' + part('month') + '-' + part('day');
  if (mode === 'daily') return day;
  const hour = Number(part('hour'));
  if (mode === 'hourly') return day + '-' + hour;
  // 凌晨属于前一晚，午夜无需再换一次。
  if (hour < 6) return bucket(timestamp - 8 * 3600000, 'daily', timeZone) + '-night';
  return day + '-' + (hour < 11 ? 'morning' : hour < 17 ? 'noon' : hour < 21 ? 'evening' : 'night');
}

const TOKEN = 'poetry.token';
const CACHE = 'poetry.current';
const SAVED = 'poetry.favorites';
async function request(path: 'token' | 'sentence', signal: AbortSignal, token?: string) {
  const response = await fetch('https://v2.jinrishici.com/' + path, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal,
    headers: token ? { 'X-User-Token': token } : {},
  });
  const result = await response.json();
  if (!response.ok || result?.status !== 'success') {
    if (result?.errCode === 2002) throw new Error('invalid-token');
    throw new Error('poetry-request');
  }
  return result.data as unknown;
}

export function createPoetrySession(storage: ScopedStorage) {
  const state = reactive({
    poem: sample,
    favorites: [] as Poem[],
    loading: false,
    saving: false,
    failed: false,
    storageError: false,
  });
  let updated = 0;
  let retryAt = 0;
  let token: string | null = null;
  const ready = Promise.all([
    storage.getJson<{ poem: unknown; updated: number }>(CACHE).catch(() => null),
    storage.getJson<unknown>(SAVED),
    storage.get(TOKEN),
  ])
    .then(([cache, saved, key]) => {
      const poem = readPoem(cache?.poem);
      if (poem && cache && Number.isFinite(cache.updated)) {
        state.poem = poem;
        updated = cache.updated;
      }
      if (Array.isArray(saved))
        state.favorites = saved.map(readPoem).filter((item): item is Poem => !!item);
      token = key;
    })
    .catch(() => {
      state.storageError = true;
    });
  async function refresh(mode: Refresh, timeZone?: string, force = false) {
    await ready;
    const now = Date.now();
    if (
      state.storageError ||
      document.hidden ||
      state.loading ||
      (!force &&
        (now < retryAt ||
          (updated && bucket(updated, mode, timeZone) === bucket(now, mode, timeZone))))
    )
      return;
    state.loading = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      if (!token) {
        const key = await request('token', controller.signal);
        if (!text(key)) throw new Error('missing-token');
        await storage.set(TOKEN, key);
        token = key;
      }
      const poem = readPoem(await request('sentence', controller.signal, token));
      if (!poem) throw new Error('invalid-poem');
      updated = Date.now();
      state.poem = poem;
      state.failed = false;
      retryAt = 0;
      // 缓存失败不影响已经展示的推荐，也不能阻止用户移除收藏。
      await storage.setJson(CACHE, { poem, updated }).catch(() => {});
    } catch (error) {
      state.failed = true;
      retryAt = Date.now() + 5 * 60000;
      if (error instanceof Error && error.message === 'invalid-token') {
        token = null;
        await storage.remove(TOKEN).catch(() => {});
      }
    } finally {
      clearTimeout(timer);
      state.loading = false;
    }
  }
  async function toggle(poem: Poem) {
    await ready;
    if (state.storageError) throw new Error('poetry-storage');
    if (state.saving) return;
    state.saving = true;
    try {
      const filtered = state.favorites.filter((f) => f.id !== poem.id);
      const next = filtered.length === state.favorites.length ? [poem, ...filtered] : filtered;
      await storage.setJson(SAVED, next);
      state.favorites = next;
    } finally {
      state.saving = false;
    }
  }
  return { state, refresh, toggle };
}

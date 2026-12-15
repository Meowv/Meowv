<script setup lang="ts">
import { computed, ref, shallowRef, watch, nextTick, onBeforeUnmount, inject } from 'vue';
import { usePreferencesStore } from '@/features/preferences';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles } from '@/contracts/files';
import { FileFailure, type FileSession } from '@/domain/file';
import { pickFiles, readHandle } from '@/core/files/browser';
import { showToast } from '@/shared/composables/useToast';
import { AppIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { useShelf, type Book } from './shelf';
import Cover from './Cover.vue';
import { PublicationLoader } from './publication/PublicationLoader';
import { createBookFingerprint } from './persistence/BookFingerprint';
import { drawCoverThumbnail } from './persistence/coverThumbnail';
import {
  DEFAULT_READER_LAYOUT,
  normalizeReaderLayout,
  readerLayoutKey,
} from './publication/defaults';
import type { Publication, BookLocator, PageProvider, RenderedPage, TocItem } from './types/reader';
import type { BookEngine } from './engine/BookEngine';
const props = defineProps<{ files: WindowFiles; visible: boolean; resume?: string }>();
const shelf = useShelf(),
  storage = inject(BOOT_RESULT_KEY, undefined)?.scopeStorage.value;
let mounted = true;
let selection = 0;
const query = ref(''),
  recent = ref(false),
  sort = ref('added'),
  busy = ref(''),
  error = ref('');
const menu = shallowRef<{ x: number; y: number; book: Book }>();
const current = shallowRef<Book>(),
  host = ref<HTMLElement>(),
  immersive = ref(false),
  toc = ref(false);
const page = ref(1),
  count = ref(0),
  kind = ref(''),
  chapters = shallowRef<TocItem[]>([]);
const profile = ref({ ...DEFAULT_READER_LAYOUT });
const appearance = ref<'system' | 'warm' | 'paper' | 'night'>('system');
const preferences = usePreferencesStore();
const media = window.matchMedia?.('(prefers-color-scheme: dark)');
function applyTheme() {
  profile.value.theme =
    appearance.value === 'system'
      ? preferences.appearance === 'dark' || (preferences.appearance === 'system' && media?.matches)
        ? 'night'
        : 'paper'
      : appearance.value;
}
function refreshTheme() {
  if (appearance.value === 'system') {
    applyTheme();
    reload();
  }
}
applyTheme();
watch(() => preferences.appearance, refreshTheme);
media?.addEventListener?.('change', refreshTheme);
onBeforeUnmount(() => media?.removeEventListener?.('change', refreshTheme));
const single = ref(false),
  flat = ref(false),
  zoom = ref(1),
  hidden = ref(document.hidden);
const visible = computed(() => props.visible && !hidden.value);
const rows = computed(() =>
  shelf.recent
    .filter((b) =>
      (b.title + ' ' + b.author).toLowerCase().includes(query.value.trim().toLowerCase()),
    )
    .sort((a, b) =>
      recent.value
        ? b.opened - a.opened
        : sort.value === 'added'
          ? b.added - a.added
          : a.title.localeCompare(b.title),
    ),
);
let file: File | undefined,
  engine: BookEngine | undefined,
  publication: Publication | undefined,
  provider: PageProvider | undefined;
let controller = new AbortController(),
  render = 0,
  timer = 0,
  dirty = false;
const pages: RenderedPage[] = [];
function flush() {
  clearTimeout(timer);
  if (dirty && current.value) void shelf.put(current.value);
  dirty = false;
}
function record(n: number) {
  if (!mounted || !provider || !current.value || !n) return;
  const book = current.value;
  page.value = n;
  book.locator = provider.locatorForPage(n);
  book.progress = n / provider.pageCount;
  dirty = true;
  clearTimeout(timer);
  timer = window.setTimeout(flush, 400);
}
function release() {
  selection++;
  flush();
  controller.abort();
  render++;
  pages.splice(0).forEach((p) => p.dispose());
  const old = publication,
    oldEngine = engine;
  publication = undefined;
  engine = undefined;
  provider = undefined;
  void (async () => {
    try {
      await oldEngine?.dispose();
    } finally {
      await old?.dispose();
    }
  })().catch(() => {});
  host.value?.replaceChildren();
  busy.value = '';
}
function back() {
  release();
  file = undefined;
  current.value = undefined;
  toc.value = false;
  immersive.value = false;
  error.value = '';
}
function flatten(items: TocItem[]): TocItem[] {
  return items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
}
async function paint(n: number) {
  const source = provider,
    canvas = host.value;
  if (!source || !canvas) return;
  const generation = ++render;
  const next: RenderedPage[] = [];
  try {
    for (let i = n; i <= Math.min(n + (single.value ? 0 : 1), source.pageCount); i++) {
      const result = await source.renderPage(i, {
        targetWidth: Math.min(1800, Math.max(800, canvas.clientWidth * 1.5)),
        quality: 'reading',
        signal: controller.signal,
      });
      next.push(result);
      if (render !== generation) return;
    }
    pages.splice(0).forEach((p) => p.dispose());
    pages.push(...next.splice(0));
    canvas.replaceChildren(...pages.map((p) => p.canvas));
    record(n);
  } finally {
    next.forEach((p) => p.dispose());
  }
}
async function read(book: Book, input: File, forceFlat = false): Promise<boolean> {
  release();
  const { signal } = (controller = new AbortController());
  current.value = book;
  file = input;
  busy.value = '正在打开…';
  error.value = '';
  zoom.value = 1;
  const progress = (p: { message: string }) => {
    if (!signal.aborted) busy.value = p.message;
  };
  try {
    applyTheme();
    profile.value = normalizeReaderLayout({
      ...profile.value,
      fontSize: Number(profile.value.fontSize) || 18,
    });
    const pub = await PublicationLoader.open(input, { signal, onProgress: progress });
    if (signal.aborted) {
      await pub.dispose();
      return false;
    }
    publication = pub;
    kind.value = pub.layout;
    chapters.value = flatten(pub.toc);
    book.title = pub.metadata.title;
    book.author = pub.metadata.authors.join('、');
    book.format = pub.format;
    const source = await pub.paginate(
      { ...profile.value },
      {
        signal,
        onProgress: progress,
        paginationKey: storage?.keyOf(
          'pagination:' + book.id + ':' + readerLayoutKey(profile.value),
        ),
      },
    );
    if (signal.aborted) {
      await source.dispose();
      return false;
    }
    if (!source.pageCount) throw new Error();
    provider = source;
    count.value = source.pageCount;
    const start = book.locator ? source.pageForLocator(book.locator) : 1;
    if (!book.cover) {
      try {
        if (pub.cover) {
          const bitmap = await createImageBitmap(pub.cover);
          try {
            book.cover = await drawCoverThumbnail(bitmap, bitmap.width, bitmap.height);
          } finally {
            bitmap.close();
          }
        } else {
          const first = await source.renderPage(1, {
            targetWidth: 300,
            quality: 'preview',
            signal,
          });
          try {
            book.cover = await drawCoverThumbnail(
              first.canvas,
              first.canvas.width,
              first.canvas.height,
            );
          } finally {
            first.dispose();
          }
        }
      } catch {
        /* 无封面时显示书名。 */
      }
    }
    await nextTick();
    if (signal.aborted || !host.value) return false;
    flat.value = forceFlat || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!flat.value) {
      try {
        const { BookEngine: Engine } = await import('./engine/BookEngine');
        if (signal.aborted) return false;
        const runtime = (engine = new Engine(host.value, {
          theme: 'dark',
          onError: () => {
            if (!signal.aborted && !busy.value) void read(book, input, true).catch(() => {});
          },
        }));
        runtime.setDisplayMode(single.value ? 'focused' : 'spread');
        runtime.subscribe((s) => {
          if (!signal.aborted && s.state === 'OPEN') record(s.currentPage);
        });
        await runtime.load(source, { initialPage: start });
        if (signal.aborted) return false;
        await runtime.open();
      } catch {
        if (signal.aborted) return false;
        if (engine) return await read(book, input, true);
        flat.value = true;
      }
    }
    if (flat.value) await paint(start);
    if (signal.aborted) return false;
    record(start);
    flush();
    return true;
  } catch {
    if (signal.aborted) return false;
    release();
    error.value = '无法阅读这本书，请检查文件格式、加密状态或文件是否损坏。';
    throw new FileFailure('unsupported');
  } finally {
    if (!signal.aborted) busy.value = '';
  }
}
function fingerprint(input: File) {
  if (
    input.size > 256 * 1024 ** 2 ||
    (/\.(txt|fb2)$/i.test(input.name) && input.size > 16 * 1024 ** 2)
  ) {
    showToast('书籍过大，文本上限为 16 MB，其他格式为 256 MB。', { kind: 'warning' });
    throw new FileFailure('unsupported');
  }
  return createBookFingerprint({
    size: input.size,
    slice: (start, end) => input.slice(start, end),
  });
}
async function receive(session: FileSession) {
  const request = ++selection;
  await shelf.ready();
  const id = await fingerprint(session.file);
  if (request !== selection || !mounted || session.signal.aborted || !visible.value)
    throw new FileFailure('cancelled');
  flush();
  const previous = shelf.rows.find((b) => b.id === id);
  const now = Date.now();
  const book: Book = {
    id,
    title: session.file.name,
    author: '',
    format: 'txt',
    progress: 0,
    added: now,
    revision: '',
    ...previous,
    opened: now,
    handle: session.handle ?? previous?.handle,
  };
  const opened = await read(book, session.file);
  if (!opened || session.signal.aborted || !visible.value) throw new FileFailure('cancelled');
}
const stop = props.files.receive(receive);
async function resumeBook(book: Book) {
  const request = ++selection;
  const stale = () => request !== selection || !mounted || !visible.value;
  try {
    const picked = book.handle
      ? { file: await readHandle(book.handle), handle: book.handle }
      : (await pickFiles(false))[0];
    if (!picked || stale()) return;
    if (picked instanceof FileFailure) throw picked;
    const id = await fingerprint(picked.file);
    if (stale()) return;
    if (id !== book.id) {
      delete book.handle;
      void shelf.put(book);
      showToast('所选内容与书架记录不符，请重新导入。', { kind: 'warning' });
      return;
    }
    await props.files.open({ ...picked, source: 'recent' });
  } catch (e) {
    if (!mounted || !visible.value || (e instanceof FileFailure && e.code === 'cancelled')) return;
    if (
      book.handle &&
      e instanceof FileFailure &&
      ['permission', 'missing', 'read'].includes(e.code)
    ) {
      delete book.handle;
      await shelf.put(book);
    }
    showToast('无法重新打开，请从书架重新选择文件。', { kind: 'warning' });
  }
}
watch(
  () => props.resume,
  async (value) => {
    if (!value) return;
    await shelf.ready();
    const book = shelf.recent[0];
    if (mounted && book && visible.value && value === props.resume) {
      if (book.handle) await resumeBook(book);
      else {
        back();
        recent.value = true;
        showToast('请点选书架中的书籍并重新选择原文件。');
      }
    }
  },
  { immediate: true },
);
function reload() {
  if (file && current.value && visible.value) void read(current.value, file).catch(() => {});
}
watch(visible, (v) => {
  if (!v) release();
  else reload();
});
function visibility() {
  hidden.value = document.hidden;
}
document.addEventListener('visibilitychange', visibility);
window.addEventListener('pagehide', flush);
onBeforeUnmount(() => {
  mounted = false;
  document.removeEventListener('visibilitychange', visibility);
  window.removeEventListener('pagehide', flush);
  stop();
  release();
});
function navigate(n: number, turn = false) {
  if (!provider || busy.value || !mounted) return;
  if (turn && flat.value && !single.value) {
    if (n > page.value && page.value + 1 >= count.value) return;
    n += n > page.value ? 1 : -1;
  }
  const target = Math.min(count.value, Math.max(1, n));
  const op = engine
    ? engine.snapshot.state === 'CLOSED'
      ? engine.open()
      : turn
        ? n > page.value
          ? engine.next()
          : engine.previous()
        : engine.jumpToPage(target)
    : paint(target);
  void op.catch(() => {
    if (visible.value) showToast('翻页失败，请重试。', { kind: 'warning' });
  });
}
function jump(locator: BookLocator) {
  if (provider) navigate(provider.pageForLocator(locator));
  toc.value = false;
}
function keys(e: KeyboardEvent) {
  if (
    e.isComposing ||
    !current.value ||
    (e.target instanceof Element && e.target.closest('input,select,textarea'))
  )
    return;
  if (e.key === 'Escape' && (immersive.value || toc.value)) {
    immersive.value = false;
    toc.value = false;
    e.preventDefault();
  }
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    navigate(page.value + (e.key === 'ArrowRight' ? 1 : -1), true);
  }
}
function action(id: string) {
  const book = menu.value?.book;
  menu.value = undefined;
  if (!book) return;
  if (id === 'read') {
    void resumeBook(book);
    return;
  }
  if (!confirm(id === 'remove' ? '从书架移除？磁盘文件将保留。' : '清除这本书的阅读进度？')) return;
  if (id === 'reset') {
    book.progress = 0;
    delete book.locator;
  }
  void shelf.put(book, id === 'remove');
}
</script>
<template>
  <section class="library" tabindex="0" @keydown="keys" @drop="files.drop" @dragover="files.drop">
    <template v-if="!current">
      <aside>
        <AppIcon name="books" size="42px" />
        <h2>资料库</h2>
        <button :aria-pressed="!recent" @click="recent = false">全部书籍</button
        ><button :aria-pressed="recent" @click="recent = true">最近阅读</button>
      </aside>
      <main>
        <header>
          <input type="search" v-model="query" placeholder="搜索书名或作者" /><select
            v-if="!recent"
            v-model="sort"
          >
            <option value="added">添加时间</option>
            <option value="name">书名</option></select
          ><button class="accent" @click="files.pick()">＋ 导入书籍</button>
        </header>
        <div class="shelf" v-if="rows.length">
          <button
            v-for="b in rows"
            :key="b.id"
            @click="resumeBook(b)"
            @contextmenu.prevent.stop="menu = { book: b, x: $event.clientX, y: $event.clientY }"
          >
            <Cover :image="b.cover" :title="b.title" /><b>{{ b.title }}</b
            ><small>{{ b.author || b.format.toUpperCase() }}</small
            ><small>{{ Math.round(b.progress * 100) }}% {{ b.handle ? '' : ' · 重新选择' }}</small>
          </button>
        </div>
        <div class="empty" v-else-if="!query">
          <AppIcon name="books" size="78px" />
          <h2>把喜爱的书放进书架</h2>
          <p>拖入本地书籍，或从设备选择文件</p>
          <button class="accent" @click="files.pick()">选择书籍…</button>
        </div>
        <div v-else class="empty">没有匹配的书籍</div>
      </main>
      <ContextMenu
        v-if="menu"
        :x="menu.x"
        :y="menu.y"
        :entries="[
          { id: 'read', label: '打开' },
          { id: 'reset', label: '清除阅读进度' },
          { id: 'remove', label: '移出书架', danger: true },
        ]"
        @select="action"
        @close="menu = undefined"
      />
    </template>
    <main v-else class="reader" :class="{ flat, single }">
      <header v-if="!immersive">
        <button @click="back">‹ 书架</button><b class="truncate flex-1">{{ current.title }}</b>
        <button v-if="chapters.length" @click="toc = !toc">目录</button>
        <button
          @click="
            single = !single;
            engine?.setDisplayMode(single ? 'focused' : 'spread');
            if (flat) navigate(page);
          "
        >
          {{ single ? '双页' : '单页' }}
        </button>
        <button
          v-for="step in [-0.2, 0.2]"
          :key="step"
          @click="engine ? engine.zoomBy(step) : (zoom = Math.max(1, Math.min(3, zoom + step)))"
        >
          {{ step > 0 ? '放大' : '缩小' }}
        </button>
        <button @click="immersive = true">沉浸</button>
      </header>
      <div class="stage">
        <div ref="host" class="canvas" :style="{ '--zoom': zoom }"></div>
        <div v-if="busy || error" class="loading">
          {{ error || busy }}<button @click="back">返回书架</button>
        </div>
        <div v-if="toc" class="chapters">
          <button v-for="(c, i) in chapters" :key="i" @click="jump(c.locator)">
            {{ c.label }}
          </button>
        </div>
        <button class="exit" v-if="immersive" @click="immersive = false">退出沉浸</button>
      </div>
      <footer v-if="!immersive && !error && !busy">
        <template v-if="kind === 'reflowable'">
          <select aria-label="主题" v-model="appearance" @change="reload">
            <option value="system">跟随系统</option>
            <option value="paper">浅色</option>
            <option value="night">深色</option>
            <option value="warm">护眼</option>
          </select>
          <label
            >字号
            <input
              type="number"
              min="14"
              max="28"
              v-model.number="profile.fontSize"
              @change="reload"
          /></label>
          <label
            >行距
            <select v-model.number="profile.lineHeight" @change="reload">
              <option v-for="n in [1.4, 1.75, 2]" :key="n">{{ n }}</option>
            </select></label
          ></template
        >
        <button @click="navigate(page - 1, true)">上一页</button
        ><input
          class="flex-1 min-w-12"
          type="range"
          aria-label="阅读进度"
          :min="1"
          :max="count"
          :value="page"
          @change="navigate(Number(($event.target as HTMLInputElement).value))"
        />
        <span>{{ page }} / {{ count }}</span
        ><button @click="navigate(page + 1, true)">下一页</button>
      </footer>
    </main>
  </section>
</template>
<style scoped>
.library,
main {
  height: 100%;
  min-width: 0;
  display: flex;
  font-size: 13px;
  color: var(--text);
  outline: none;
}
main {
  flex: 1;
  flex-direction: column;
  background: var(--surface);
}
aside {
  width: 18%;
  padding: 20px 12px;
  background: var(--meowv-os-tile);
}
h2 {
  font-size: 17px;
  font-weight: 650;
  margin: 12px 0;
}
button,
select,
input:not([type='range']) {
  border-radius: 8px;
  padding: 7px 10px;
  background: var(--meowv-os-input-bg);
  color: inherit;
}
button:hover,
button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
button.accent {
  background: #c3511b;
  color: white;
}
aside button,
.chapters button {
  display: block;
  width: 100%;
  text-align: left;
  margin-bottom: 6px;
  background: transparent;
}
header,
footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
}
input[type='search'] {
  flex: 1;
  min-width: 60px;
}
input[type='number'] {
  width: 62px;
}
.empty,
.loading {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-muted);
}
.empty button {
  margin-top: 12px;
}
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(142px, 1fr));
  gap: 20px;
  overflow: auto;
  padding: 14px;
}
.shelf button {
  display: grid;
  text-align: left;
  gap: 5px;
  min-width: 0;
  background: transparent;
}
.shelf button:hover {
  background: var(--meowv-os-hover);
}
.shelf b,
.shelf small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shelf small {
  color: var(--text-muted);
}
.shelf :deep(.book-cover) {
  width: 100%;
  margin-bottom: 8px;
}
.stage {
  flex: 1;
  position: relative;
  background: #24252a;
  min-height: 0;
}
.canvas,
.loading {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.canvas :deep(canvas) {
  width: 100%;
  height: 100%;
  touch-action: none;
}
.flat .canvas {
  display: flex;
  justify-content: safe center;
  align-items: safe center;
  overflow: auto;
  gap: 3px;
}
.flat .canvas :deep(canvas) {
  flex: none;
  object-fit: contain;
  height: calc(100% * var(--zoom));
  width: auto;
  max-width: calc(49% * var(--zoom));
  touch-action: auto;
}
.flat.single .canvas :deep(canvas),
.flat .canvas :deep(canvas:only-child) {
  max-width: calc(100% * var(--zoom));
}
.chapters,
.exit {
  position: absolute;
  top: 8px;
  right: 10px;
  background: var(--surface);
  max-height: 90%;
  overflow: auto;
  border-radius: 10px;
  padding: 10px;
  max-width: 65%;
}
.loading {
  color: white;
  background: #24252a;
}
</style>

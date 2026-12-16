<script setup lang="ts">
import { defaultT } from '@/i18n';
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
const library = ref<HTMLElement>();
const customFontSize = ref(false);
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
const singlePreference = ref<boolean>();
const compact = ref(false);
const single = computed(() => singlePreference.value ?? compact.value);
watch(host, (el, _, cleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (width) compact.value = width < 680;
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
watch(single, (value) => {
  engine?.setDisplayMode(value ? 'focused' : 'spread');
  if (flat.value) navigate(page.value);
});
const flat = ref(false),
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
  busy.value = defaultT('books.opening');
  error.value = '';
  zoom.value = 1;
  const progress = (p: { message: string }) => {
    if (!signal.aborted) busy.value = p.message;
  };
  try {
    applyTheme();
    const width = library.value?.clientWidth;
    if (!customFontSize.value)
      profile.value.fontSize = width && width < 680 ? 28 : DEFAULT_READER_LAYOUT.fontSize;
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
    if (host.value.clientWidth) compact.value = host.value.clientWidth < 680;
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
    error.value = defaultT('books.openError');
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
    showToast(defaultT('books.sizeLimit'), { kind: 'warning' });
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
      showToast(defaultT('books.mismatch'), { kind: 'warning' });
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
    showToast(defaultT('books.reopenError'), { kind: 'warning' });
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
        showToast(defaultT('books.reselect'));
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
    if (visible.value) showToast(defaultT('books.turnError'), { kind: 'warning' });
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
  if (!confirm(id === 'remove' ? defaultT('books.removePrompt') : defaultT('books.resetPrompt')))
    return;
  if (id === 'reset') {
    book.progress = 0;
    delete book.locator;
  }
  void shelf.put(book, id === 'remove');
}
</script>
<template>
  <section
    ref="library"
    class="library"
    tabindex="0"
    @keydown="keys"
    @drop="files.drop"
    @dragover="files.drop"
  >
    <template v-if="!current">
      <aside>
        <AppIcon name="books" size="42px" />
        <h2>{{ defaultT('books.library') }}</h2>
        <button :aria-pressed="!recent" @click="recent = false">
          {{ defaultT('books.all') }}</button><button :aria-pressed="recent" @click="recent = true">
          {{ defaultT('books.recent') }}
        </button>
      </aside>
      <main>
        <header>
          <input type="search" v-model="query" :placeholder="defaultT('books.search')" /><select
            v-if="!recent"
            v-model="sort"
          >
            <option value="added">{{ defaultT('books.added') }}</option>
            <option value="name">{{ defaultT('books.bookTitle') }}</option></select
          ><button class="accent" @click="files.pick()">{{ defaultT('books.import') }}</button>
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
            ><small
              >{{ Math.round(b.progress * 100) }}%
              {{ b.handle ? '' : defaultT('books.pickAgain') }}</small
            >
          </button>
        </div>
        <div class="empty" v-else-if="!query">
          <AppIcon name="books" size="78px" />
          <h2>{{ defaultT('books.emptyTitle') }}</h2>
          <p>{{ defaultT('books.emptyHint') }}</p>
          <button class="accent" @click="files.pick()">{{ defaultT('books.pick') }}</button>
        </div>
        <div v-else class="empty">{{ defaultT('books.empty') }}</div>
      </main>
      <ContextMenu
        v-if="menu"
        :x="menu.x"
        :y="menu.y"
        :entries="[
          { id: 'read', label: defaultT('files.open') },
          { id: 'reset', label: defaultT('books.reset') },
          { id: 'remove', label: defaultT('books.remove'), danger: true },
        ]"
        @select="action"
        @close="menu = undefined"
      />
    </template>
    <main v-else class="reader" :class="{ flat, single }">
      <header v-if="!immersive">
        <button @click="back">{{ defaultT('books.shelf') }}</button><b class="truncate flex-1">{{
          current.title
        }}</b>
        <button v-if="chapters.length" @click="toc = !toc">{{ defaultT('books.toc') }}</button>
        <button @click="singlePreference = !single">
          {{ single ? defaultT('books.spread') : defaultT('books.single') }}
        </button>
        <button
          v-for="step in [-0.2, 0.2]"
          :key="step"
          @click="engine ? engine.zoomBy(step) : (zoom = Math.max(1, Math.min(3, zoom + step)))"
        >
          {{ step > 0 ? defaultT('documents.zoomIn') : defaultT('documents.zoomOut') }}
        </button>
        <button @click="immersive = true">{{ defaultT('books.immersive') }}</button>
      </header>
      <div class="stage">
        <div ref="host" class="canvas" :style="{ '--zoom': zoom }"></div>
        <div v-if="busy || error" class="loading">
          {{ error || busy }}<button @click="back">{{ defaultT('books.back') }}</button>
        </div>
        <div v-if="toc" class="chapters">
          <button v-for="(c, i) in chapters" :key="i" @click="jump(c.locator)">
            {{ c.label }}
          </button>
        </div>
        <button class="exit" v-if="immersive" @click="immersive = false">
          {{ defaultT('books.exitImmersive') }}
        </button>
      </div>
      <footer v-if="!immersive && !error && !busy">
        <template v-if="kind === 'reflowable'">
          <select :aria-label="defaultT('books.theme')" v-model="appearance" @change="reload">
            <option value="system">{{ defaultT('books.system') }}</option>
            <option value="paper">{{ defaultT('books.light') }}</option>
            <option value="night">{{ defaultT('books.dark') }}</option>
            <option value="warm">{{ defaultT('books.warm') }}</option>
          </select>
          <label
            >{{ defaultT('books.fontSize') }}
            <input
              type="number"
              min="14"
              max="28"
              v-model.number="profile.fontSize"
              @change="
                customFontSize = true;
                reload();
              "
          /></label>
          <label
            >{{ defaultT('books.spacing') }}
            <select v-model.number="profile.lineHeight" @change="reload">
              <option v-for="n in [1.4, 1.75, 2]" :key="n">{{ n }}</option>
            </select></label
          ></template
        >
        <button @click="navigate(page - 1, true)">{{ defaultT('picker.previous') }}</button><input
          class="flex-1 min-w-12"
          type="range"
          :aria-label="defaultT('books.progress')"
          :min="1"
          :max="count"
          :value="page"
          @change="navigate(Number(($event.target as HTMLInputElement).value))"
        />
        <span>{{ page }} / {{ count }}</span
        ><button @click="navigate(page + 1, true)">{{ defaultT('picker.next') }}</button>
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
  border-radius: var(--radius-control-compact);
  padding: 7px 10px;
  background: var(--meowv-os-input-bg);
  color: inherit;
}
button:hover:not(:disabled),
button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
button.accent {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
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
  min-height: var(--control-size-touch);
  margin-top: var(--space-3);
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
:is(button, select, input):focus-visible:not(:disabled) {
  background-color: var(--meowv-os-focus);
}
button.accent:is(:hover, :focus-visible):not(:disabled) {
  background-color: color-mix(in srgb, var(--meowv-os-accent) 82%, var(--text));
}
</style>

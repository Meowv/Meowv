<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref, shallowRef, watch, nextTick, onBeforeUnmount, inject, useId } from 'vue';
import { usePreferencesStore } from '@/features/preferences';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles } from '@/contracts/files';
import { FileFailure, type FileSession } from '@/domain/file';
import { pickFiles, readHandle } from '@/core/files/browser';
import { showToast } from '@/shared/composables/useToast';
import { AppIcon, UiIcon } from '@/shared/icons';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { windowContextMenuPosition, type WindowContextMenuPosition } from '@/shared/ui/contextMenu';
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
import { getSpread } from './engine/spreads';
const props = defineProps<{
  files: WindowFiles;
  visible: boolean;
  resume?: string;
  isForeground?: () => boolean;
}>();
const shelf = useShelf(),
  storage = inject(BOOT_RESULT_KEY, undefined)?.scopeStorage.value;
let mounted = true;
let selection = 0;
const query = ref(''),
  recent = ref(false),
  sort = ref('added'),
  busy = ref(''),
  error = ref('');
const menu = shallowRef<WindowContextMenuPosition & { book: Book }>();
const ownsMenu = () => props.visible && (props.isForeground?.() ?? true);
watch(ownsMenu, (on) => {
  if (on) return;
  menu.value = undefined;
  toc.value = false;
});
function openBookMenu(book: Book, event: MouseEvent) {
  const position = windowContextMenuPosition(event);
  if (position && ownsMenu()) menu.value = { ...position, book };
}
const current = shallowRef<Book>(),
  host = ref<HTMLElement>(),
  immersive = ref(false),
  toc = ref(false);
const page = ref(1),
  count = ref(0),
  kind = ref(''),
  chapters = shallowRef<TocItem[]>([]);
const library = ref<HTMLElement>();
const immersiveTrigger = ref<HTMLButtonElement>();
const tocTrigger = ref<HTMLButtonElement>();
const tocPanel = ref<HTMLElement>();
const previousTrigger = ref<HTMLButtonElement>();
const nextTrigger = ref<HTMLButtonElement>();
const tocId = useId();
const currentRange = shallowRef<{ first: number; last: number }>();
const ready = computed(() => !!currentRange.value && !busy.value && !error.value);
const canPrevious = computed(() => ready.value && currentRange.value!.first > 1);
const canNext = computed(() => ready.value && currentRange.value!.last < count.value);
watch([canPrevious, canNext], ([previous, next], [wasPrevious, wasNext]) => {
  const active = document.activeElement;
  if (
    ownsMenu() &&
    ((!previous && wasPrevious && active === previousTrigger.value) ||
      (!next && wasNext && active === nextTrigger.value))
  ) {
    // 浏览器会移走已禁用按钮的焦点；保持方向键还在阅读窗口内。
    restorePopupFocus(library.value);
  }
});
const position = computed(() => {
  const range = currentRange.value;
  if (!range) return { text: '', label: '' };
  const countValue = count.value;
  const { first, last } = range;
  return first === last
    ? {
        text: `${first} / ${countValue}`,
        label: defaultT('books.visiblePage', { page: first, count: countValue }),
      }
    : {
        text: `${first}–${last} / ${countValue}`,
        label: defaultT('books.visibleSpread', { first, last, count: countValue }),
      };
});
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
  chapters.value = [];
  toc.value = false;
  currentRange.value = undefined;
  kind.value = '';
  count.value = 0;
  page.value = 1;
  flat.value = false;
  zoom.value = 1;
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
  const { signal } = controller;
  const generation = ++render;
  const last = Math.min(n + (single.value ? 0 : 1), source.pageCount);
  const next: RenderedPage[] = [];
  try {
    for (let i = n; i <= last; i++) {
      const result = await source.renderPage(i, {
        targetWidth: Math.min(1800, Math.max(800, canvas.clientWidth * 1.5)),
        quality: 'reading',
        signal,
      });
      next.push(result);
      if (render !== generation) return;
    }
    pages.splice(0).forEach((p) => p.dispose());
    pages.push(...next.splice(0));
    canvas.replaceChildren(...pages.map((p) => p.canvas));
    currentRange.value = { first: n, last };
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
          if (signal.aborted || s.state !== 'OPEN') return;
          if (s.displayMode === 'spread') {
            const spread = getSpread(s.spreadIndex, s.pageCount);
            const first = spread.leftPage ?? spread.rightPage ?? s.currentPage;
            currentRange.value = { first, last: spread.rightPage ?? first };
          } else {
            currentRange.value = { first: s.currentPage, last: s.currentPage };
          }
          record(s.currentPage);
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
    kind.value = pub.layout;
    chapters.value = flatten(pub.toc);
    flush();
    return true;
  } catch {
    if (signal.aborted) return false;
    release();
    error.value = defaultT('books.openError');
    throw new FileFailure('read', true);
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
    throw new FileFailure('read', true);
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
    if (
      !mounted ||
      !visible.value ||
      (e instanceof FileFailure && (e.code === 'cancelled' || e.presented))
    )
      return;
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
  if (turn && flat.value && !single.value) n += n > page.value ? 1 : -1;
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
function turnPage(forward: boolean) {
  if (!(forward ? canNext.value : canPrevious.value)) return;
  navigate(page.value + (forward ? 1 : -1), true);
}
function closeToc(refocus = false) {
  toc.value = false;
  if (refocus)
    void nextTick(() => {
      if (mounted && ownsMenu() && ready.value) restorePopupFocus(tocTrigger.value);
    });
}
function toggleToc() {
  if (toc.value) closeToc(true);
  else if (ready.value && chapters.value.length) toc.value = true;
}
watch(
  toc,
  (open, _, cleanup) => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !tocTrigger.value?.contains(target) &&
        !tocPanel.value?.contains(target)
      )
        closeToc();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    cleanup(() => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    });
    restorePopupFocus(tocPanel.value?.querySelector('button'));
  },
  { flush: 'post' },
);
function jump(locator: BookLocator) {
  if (provider && ready.value) navigate(provider.pageForLocator(locator));
  closeToc(true);
}
async function setImmersive(active: boolean) {
  toc.value = false;
  immersive.value = active;
  await nextTick();
  if (!mounted || !visible.value || active !== immersive.value) return;
  const target = active ? library.value : immersiveTrigger.value;
  target?.focus({ preventScroll: true });
}

const flatGestures = computed(
  () => immersive.value && flat.value && zoom.value === 1 && ready.value && !toc.value,
);
let touchStart: PointerEvent | undefined;
function startTurn(event: PointerEvent) {
  touchStart = undefined;
  if (!flatGestures.value || !event.isPrimary || event.button !== 0) return;
  // 保留系统边缘手势。放大后的平移、多指缩放和 3D 交互均交还原有引擎。
  if (
    event.pointerType === 'touch' &&
    Math.min(event.clientX, window.innerWidth - event.clientX) < 20
  )
    return;
  touchStart = event;
}
function endTurn(event: PointerEvent) {
  const start = touchStart;
  touchStart = undefined;
  if (!start || start.pointerId !== event.pointerId || !flatGestures.value || !host.value) return;
  const dx = event.clientX - start.clientX;
  const dy = event.clientY - start.clientY;
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    turnPage(dx < 0);
  } else if (Math.hypot(dx, dy) < 10 && event.timeStamp - start.timeStamp < 500) {
    const rect = host.value.getBoundingClientRect();
    const fraction = (event.clientX - rect.left) / rect.width;
    if (fraction < 0.2 || fraction > 0.8) turnPage(fraction > 0.8);
  }
}
function keys(e: KeyboardEvent) {
  if (
    e.isComposing ||
    e.keyCode === 229 ||
    e.defaultPrevented ||
    !visible.value ||
    !current.value ||
    (e.target instanceof Element && e.target.closest('input,select,textarea'))
  )
    return;
  if (isPopupEscape(e) && (immersive.value || toc.value)) {
    e.preventDefault();
    e.stopPropagation();
    if (toc.value) closeToc(true);
    else void setImmersive(false);
    return;
  }
  if (
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    (e.target instanceof Element && e.target.closest('button, [contenteditable]'))
  )
    return;
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    turnPage(e.key === 'ArrowRight');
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
          ><button class="meowv-os-primary-button" @click="files.pick()">
            {{ defaultT('books.import') }}
          </button>
        </header>
        <div class="shelf" v-if="rows.length">
          <button
            v-for="b in rows"
            :key="b.id"
            @click="resumeBook(b)"
            @contextmenu.prevent.stop="openBookMenu(b, $event)"
          >
            <Cover :image="b.cover" :title="b.title" /><b>{{ b.title }}</b
            ><small>{{ b.author || b.format.toUpperCase() }}</small
            ><small
              >{{ Math.round(b.progress * 100) }}%
              {{ b.handle ? '' : defaultT('books.pickAgain') }}</small
            >
          </button>
        </div>
        <AppContentState
          v-else
          class="shelf-state"
          kind="empty"
          :icon="query ? 'search' : 'book-open'"
          :label="defaultT(query ? 'books.empty' : 'books.emptyTitle')"
          :detail="query ? undefined : defaultT('books.emptyHint')"
          :action-label="query ? undefined : defaultT('books.pick')"
          @action="files.pick()"
        />
      </main>
      <Teleport v-if="menu" :to="menu.portal">
        <ContextMenu
          :key="menu.book.id"
          :x="menu.x"
          :y="menu.y"
          :return-target="menu.trigger"
          :layer="menu.layer"
          :owner-active="ownsMenu"
          :entries="[
            { id: 'read', label: defaultT('files.open') },
            { id: 'reset', label: defaultT('books.reset') },
            { id: 'remove', label: defaultT('books.remove'), danger: true },
          ]"
          data-ignore-space-lock
          @select="action"
          @close="menu = undefined"
        />
      </Teleport>
    </template>
    <main v-else class="reader" :class="{ flat, single }">
      <header v-if="!immersive">
        <button @click="back">{{ defaultT('books.shelf') }}</button><b class="truncate flex-1">{{
          current.title
        }}</b>
        <template v-if="ready">
          <button
            v-if="chapters.length"
            ref="tocTrigger"
            :aria-expanded="toc"
            :aria-controls="toc ? tocId : undefined"
            @click="toggleToc"
          >
            {{ defaultT('books.toc') }}
          </button>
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
          <button ref="immersiveTrigger" @click="setImmersive(true)">
            {{ defaultT('books.immersive') }}
          </button>
        </template>
      </header>
      <div v-else class="immersive-tools">
        <template v-if="ready">
          <button
            ref="previousTrigger"
            :aria-label="defaultT('picker.previous')"
            :disabled="!canPrevious"
            @click="turnPage(false)"
          >
            <UiIcon name="chevron-left" :size="18" />
          </button>
          <span role="status" aria-live="polite" :aria-label="position.label">{{
            position.text
          }}</span>
          <button
            ref="nextTrigger"
            :aria-label="defaultT('picker.next')"
            :disabled="!canNext"
            @click="turnPage(true)"
          >
            <UiIcon name="chevron-right" :size="18" />
          </button>
          <button
            v-if="chapters.length"
            ref="tocTrigger"
            :aria-expanded="toc"
            :aria-controls="toc ? tocId : undefined"
            @click="toggleToc"
          >
            {{ defaultT('books.toc') }}
          </button>
        </template>
        <button class="exit" @click="setImmersive(false)">
          {{ defaultT('books.exitImmersive') }}
        </button>
      </div>
      <div class="stage">
        <div
          ref="host"
          class="canvas"
          :class="{ 'flat-gestures': flatGestures }"
          :style="{ '--zoom': zoom }"
          @pointerdown="startTurn"
          @pointerup="endTurn"
          @pointercancel="touchStart = undefined"
        ></div>
        <AppContentState
          v-if="busy || error"
          class="reader-state"
          :kind="error ? 'error' : 'loading'"
          :label="error || busy"
          :action-label="defaultT('books.back')"
          @action="back"
        />
        <div
          v-if="toc && ready"
          :id="tocId"
          ref="tocPanel"
          class="chapters"
          role="region"
          :aria-label="defaultT('books.toc')"
        >
          <button v-for="(c, i) in chapters" :key="i" @click="jump(c.locator)">
            {{ c.label }}
          </button>
        </div>
      </div>
      <footer v-if="!immersive && ready">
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
        <button ref="previousTrigger" :disabled="!canPrevious" @click="turnPage(false)">
          {{ defaultT('picker.previous') }}</button><input
          class="flex-1 min-w-12"
          type="range"
          :aria-label="defaultT('books.progress')"
          :aria-valuetext="position.label"
          :min="1"
          :max="count"
          :value="page"
          @change="navigate(Number(($event.target as HTMLInputElement).value))"
        />
        <span role="status" :aria-label="position.label">{{ position.text }}</span><button
          ref="nextTrigger"
          :disabled="!canNext"
          @click="turnPage(true)"
        >
          {{ defaultT('picker.next') }}
        </button>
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
aside h2 {
  font-size: 17px;
  font-weight: 650;
  margin: 12px 0;
}
button:not(.meowv-os-primary-button, .immersive-tools button),
select,
input:not([type='range']) {
  border-radius: var(--radius-control-compact);
  padding: 7px 10px;
  background: var(--meowv-os-input-bg);
  color: inherit;
}
button:not(.meowv-os-primary-button, .immersive-tools button):hover:not(:disabled),
button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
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
.shelf-state {
  flex: 1;
  min-height: 0;
  overflow: auto;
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
.reader-state {
  position: absolute;
  inset: 0;
}
.canvas {
  overflow: hidden;
}
.reader-state {
  background: var(--surface);
  overflow: auto;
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
.flat .canvas.flat-gestures,
.flat .canvas.flat-gestures :deep(canvas) {
  touch-action: pan-y pinch-zoom;
}
.chapters {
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
:is(button:not(.meowv-os-primary-button, .immersive-tools button), select, input):focus-visible:not(
    :disabled
  ) {
  background-color: var(--meowv-os-focus);
}
/* 独立于书页的窄控制区：不遮挡目录、首行，前景和背景不依赖纸色。 */
.immersive-tools {
  display: flex;
  align-items: center;
  padding: 4px 8px;
  gap: 4px;
  color: var(--meowv-os-on-image);
  background: #24252a;
  font-variant-numeric: tabular-nums;
}
.immersive-tools button {
  display: grid;
  place-items: center;
  min-width: 44px;
  min-height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-control-compact);
  color: var(--meowv-os-on-image);
  background: var(--meowv-os-image-badge);
}
.immersive-tools .exit {
  margin-left: auto;
}
.reader :is(footer, .immersive-tools) button:disabled {
  opacity: 0.45;
  cursor: default;
}
.immersive-tools button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--meowv-os-image-badge), var(--meowv-os-on-image) 12%);
}
.immersive-tools button:focus-visible {
  color: var(--meowv-os-image-badge);
  background: var(--meowv-os-on-image);
}
@media (any-pointer: coarse) {
  .immersive-tools button {
    min-height: 44px;
  }
}
</style>

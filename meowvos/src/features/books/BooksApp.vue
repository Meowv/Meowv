<script setup lang="ts">
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import { builtinFile, listBooks, sample } from './builtin';
import { themeColors } from './reader-theme';
import { bookBitmap } from './publication/bookBitmap';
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
import {
  isWindowCommandMenuTarget,
  useWindowCommands,
  windowCommandButton,
  type WindowCommand,
} from '@/shared/windows/commands';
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
  layout.value = false;
  toc.value = false;
});
function openBookMenu(book: Book, event: MouseEvent) {
  const position = windowContextMenuPosition(event);
  if (position && ownsMenu()) menu.value = { ...position, book };
}
const current = shallowRef<Book>(),
  host = ref<HTMLElement>(),
  immersive = ref(false),
  toc = ref(false),
  layout = ref(false);
const page = ref(1),
  count = ref(0),
  kind = ref(''),
  chapters = shallowRef<(TocItem & { depth: number })[]>([]);
const closed = ref(false);
const library = ref<HTMLElement>();
const bookTitle = ref('');
const immersiveTrigger = ref<HTMLButtonElement>();
const tocTrigger = ref<HTMLButtonElement>();
const tocPanel = ref<HTMLElement>();
const layoutTrigger = ref<HTMLButtonElement>();
const layoutPanel = ref<HTMLElement>();
const previousTrigger = ref<HTMLButtonElement>();
const nextTrigger = ref<HTMLButtonElement>();
const tocId = useId();
const layoutId = useId();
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
const appearance = useLocalPreference<'system' | 'warm' | 'paper' | 'night'>(
  'books-paper',
  'system',
  (v) => typeof v === 'string' && ['system', 'warm', 'paper', 'night'].includes(v),
);
const savedLayout = useLocalPreference('books-type', DEFAULT_READER_LAYOUT, (v) => {
  if (!v || typeof v !== 'object') return false;
  const p = v as typeof DEFAULT_READER_LAYOUT;
  return [p.fontSize, p.pageMargin, p.lineHeight].every(Number.isFinite);
});
watch(savedLayout, (p) => {
  if (!mounted) return;
  profile.value = normalizeReaderLayout({ ...p, theme: profile.value.theme });
  customFontSize.value = true;
});
function typography() {
  const normalized = normalizeReaderLayout(profile.value);
  savedLayout.value = normalized;
  customFontSize.value = true;
  reload();
}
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
const singlePreference = useLocalPreference<boolean | undefined>(
  'books-single',
  undefined,
  (v) => typeof v === 'boolean',
);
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
const continuation = computed(() =>
  !query.value.trim()
    ? shelf.recent.find((b) => b.locator && b.progress > 0 && b.progress < 1)
    : undefined,
);
const recentCount = computed(() => shelf.recent.filter((b) => b.locator && b.progress > 0).length);
const rows = computed(() =>
  shelf.recent
    .filter(
      (b) =>
        (!recent.value || (b.locator && b.progress > 0)) &&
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
const textMode = ref(false),
  textContent = ref(''),
  textHost = ref<HTMLElement>();
watch(
  [textMode, ready, visible, () => currentRange.value?.first, () => currentRange.value?.last],
  async ([enabled, loaded, shown, first, last], _, cleanup) => {
    const source = provider;
    textContent.value = '';
    if (!enabled || !loaded || !shown || !first || !last || !source?.pageText) return;
    const task = new AbortController();
    cleanup(() => task.abort());
    if (textHost.value) textHost.value.scrollTop = 0;
    try {
      const parts: string[] = [];
      for (let i = first; i <= last; i++) parts.push(await source.pageText(i, task.signal));
      if (!task.signal.aborted)
        textContent.value = parts.join('\n').trim() || defaultT('books.noText');
    } catch {
      if (!task.signal.aborted) textContent.value = defaultT('books.textError');
    }
  },
);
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
const chapterPages = computed(() =>
  chapters.value.map((chapter) => provider?.pageForLocator(chapter.locator) ?? 1),
);
const currentChapter = computed(() => {
  const starts = chapterPages.value;
  for (let i = starts.length - 1; i >= 0; i--) {
    if (starts[i]! <= page.value) return i;
  }
  return -1;
});
const progressLabel = computed(() =>
  [
    chapters.value[currentChapter.value]?.label,
    position.value.label,
    count.value
      ? defaultT('books.resumeProgress', { progress: Math.round((page.value / count.value) * 100) })
      : '',
  ]
    .filter(Boolean)
    .join(' · '),
);
function release(keepLayout = false) {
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
  if (!keepLayout) {
    layout.value = false;
    kind.value = '';
  }
  currentRange.value = undefined;
  closed.value = false;
  count.value = 0;
  page.value = 1;
  flat.value = false;
  zoom.value = 1;
  busy.value = '';
}
function back() {
  textMode.value = false;
  release();
  file = undefined;
  current.value = undefined;
  toc.value = false;
  immersive.value = false;
  error.value = '';
}
function returnToShelf() {
  back();
  void nextTick(() => {
    if (mounted && ownsMenu() && !current.value) restorePopupFocus(library.value);
  });
}
function flatten(items: TocItem[], depth = 0): (TocItem & { depth: number })[] {
  return items.flatMap((item) => [{ ...item, depth }, ...flatten(item.children ?? [], depth + 1)]);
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
  // 同一本书重排时保留排版面板及其焦点；切书和错误仍清理旧控件。
  release(layout.value && current.value === book);
  const { signal } = (controller = new AbortController());
  current.value = book;
  bookTitle.value = book.title;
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
    bookTitle.value = book.title;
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
    if (!source.pageText) textMode.value = false;
    provider = source;
    count.value = source.pageCount;
    const start = book.locator ? source.pageForLocator(book.locator) : 1;
    if (!book.cover) {
      try {
        if (pub.cover) {
          const bitmap = await bookBitmap(pub.cover, 300, signal);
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
          if (signal.aborted) return;
          closed.value = s.state === 'CLOSED';
          if (s.state !== 'OPEN') return;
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
const catalogOpen = ref(false),
  catalogNames = ref<string[]>([]),
  fetching = ref(false);
let download: AbortController | undefined;
onBeforeUnmount(() => download?.abort());
async function refreshCatalog() {
  download?.abort();
  const { signal } = (download = new AbortController());
  fetching.value = true;
  try {
    const list = await listBooks(signal);
    if (!signal.aborted) {
      catalogNames.value = list;
      if (!list.length) showToast(defaultT('books.noCatalog'));
    }
  } catch {
    if (!signal.aborted) showToast(defaultT('books.noCatalog'));
  } finally {
    if (!signal.aborted) fetching.value = false;
  }
}
async function openBuiltin(name: string) {
  download?.abort();
  const { signal } = (download = new AbortController());
  const mark = ++selection;
  fetching.value = true;
  try {
    await shelf.ready();
    const input = await builtinFile(name, signal);
    const id = 'builtin:' + (await fingerprint(input));
    if (signal.aborted || !mounted || !visible.value || selection !== mark) return;
    const now = Date.now();
    catalogOpen.value = false;
    const old = shelf.rows.find((b) => b.id === id);
    await read(
      {
        id,
        title: name,
        author: '',
        format: 'txt',
        progress: 0,
        revision: '',
        added: now,
        ...old,
        opened: now,
        builtin: name,
      },
      input,
    );
  } catch {
    if (!signal.aborted && mounted && !error.value) showToast(defaultT('books.reopenError'));
  } finally {
    if (!signal.aborted) fetching.value = false;
  }
}
async function resumeBook(book: Book) {
  if (book.builtin) return openBuiltin(book.builtin);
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
      if (book.handle || book.builtin) await resumeBook(book);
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
async function toggleCover() {
  const runtime = engine;
  if (!runtime || !ready.value) return;
  try {
    if (closed.value) await runtime.open();
    else await runtime.close();
  } catch {
    if (engine === runtime) showToast(defaultT('books.turnError'));
  }
}
function jumpNumber(event: Event) {
  const field = event.target as HTMLInputElement;
  if (!field.checkValidity() || !field.value) {
    field.value = String(page.value);
    return;
  }
  navigate(field.valueAsNumber);
}
function turnPage(forward: boolean) {
  if (!(forward ? canNext.value : canPrevious.value)) return;
  navigate(page.value + (forward ? 1 : -1), true);
}
function tocButton() {
  return immersive.value
    ? tocTrigger.value
    : (windowCommandButton(library.value, 'view.toggle-directory') ?? tocTrigger.value);
}
function closeToc(refocus = false) {
  toc.value = false;
  if (refocus)
    void nextTick(() => {
      if (mounted && ownsMenu() && ready.value) restorePopupFocus(tocButton());
    });
}
function toggleToc() {
  if (toc.value) closeToc(true);
  else if (ready.value && chapters.value.length) {
    closeLayout();
    toc.value = true;
  }
}
function closeLayout(refocus = false) {
  layout.value = false;
  if (refocus)
    void nextTick(() => {
      if (mounted && ownsMenu()) restorePopupFocus(layoutTrigger.value);
    });
}
function toggleLayout() {
  if (layout.value) closeLayout(true);
  else if (ready.value) {
    closeToc();
    layout.value = true;
  }
}
watch(
  [toc, layout],
  ([outline, settings], _, cleanup) => {
    if (!outline && !settings) return;
    const trigger = () => (outline ? tocButton() : layoutTrigger.value);
    const panel = outline ? tocPanel : layoutPanel;
    const close = outline ? closeToc : closeLayout;
    const outside = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !isWindowCommandMenuTarget(target, library.value) &&
        !trigger()?.contains(target) &&
        !panel.value?.contains(target)
      )
        close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    cleanup(() => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    });
    // 焦点回到当前章节，必要时只滚动目录本身，不移动书页和工具栏。
    const root = panel.value;
    const initial =
      root?.querySelector<HTMLElement>(outline ? '[aria-current="location"]' : 'select, button') ??
      root?.querySelector<HTMLButtonElement>('button');
    restorePopupFocus(initial);
    if (outline && root && initial) {
      const row = initial.getBoundingClientRect();
      const bounds = root.getBoundingClientRect();
      if (row.top < bounds.top || row.bottom > bounds.bottom)
        root.scrollTop += row.top - bounds.top;
    }
  },
  { flush: 'post' },
);
function jump(locator: BookLocator) {
  if (provider && ready.value) navigate(provider.pageForLocator(locator));
  closeToc(true);
}
async function setImmersive(active: boolean) {
  toc.value = false;
  layout.value = false;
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
function escapeLayer(event: KeyboardEvent) {
  if (!visible.value || !ownsMenu() || !current.value || !isPopupEscape(event)) return false;
  if (layout.value) closeLayout(true);
  else if (toc.value) closeToc(true);
  else if (immersive.value) void setImmersive(false);
  else return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}
watch(library, (element, _, cleanup) => {
  // 标题目录键与正文共享这一层 Esc，标题获焦时不落到关窗。
  const frame = element?.closest<HTMLElement>('[data-window-frame]');
  if (!frame) return;
  frame.addEventListener('keydown', escapeLayer);
  cleanup(() => frame.removeEventListener('keydown', escapeLayer));
});
function keys(e: KeyboardEvent) {
  if (
    e.isComposing ||
    e.keyCode === 229 ||
    e.defaultPrevented ||
    !visible.value ||
    !ownsMenu() ||
    !current.value
  )
    return;
  if (escapeLayer(e)) return;
  if (
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    (e.target instanceof Element &&
      e.target.closest('input, select, textarea, button, [contenteditable]'))
  )
    return;
  if (toc.value || layout.value) return;
  if (e.key.toLowerCase() === 'f' && !e.repeat) {
    e.preventDefault();
    void setImmersive(!immersive.value);
    return;
  }
  if (e.key === ' ' && textMode.value) return;
  if (['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', ' '].includes(e.key)) {
    e.preventDefault();
    turnPage(['ArrowRight', 'PageDown', ' '].includes(e.key));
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
const inWindow = useWindowCommands(
  (): WindowCommand[] => {
    const openBook: WindowCommand = {
      id: 'file.open',
      section: 'file',
      label: defaultT('books.pick'),
      icon: 'folder',
      invoke: () => props.files.pick(),
    };
    if (!current.value) return [openBook];
    return [
      openBook,
      ...(!immersive.value
        ? [
            {
              id: 'view.return-shelf',
              section: 'view',
              label: defaultT('books.back'),
              icon: 'chevron-left',
              placement: 'leading',
              invoke: returnToShelf,
            } satisfies WindowCommand,
          ]
        : []),
      {
        id: 'view.toggle-directory',
        section: 'view',
        label: defaultT(toc.value ? 'books.hideToc' : 'books.showToc'),
        icon: 'list',
        enabled: ready.value && !!chapters.value.length,
        checked: toc.value,
        expanded: toc.value,
        controls: toc.value ? tocId : undefined,
        placement:
          !immersive.value && ready.value && chapters.value.length ? 'trailing' : undefined,
        invoke: toggleToc,
      },
      ...(!immersive.value
        ? [
            {
              id: 'view.layout',
              section: 'view',
              label: defaultT('books.layout'),
              icon: 'adjustments',
              enabled: ready.value,
              checked: layout.value,
              invoke: toggleLayout,
            } satisfies WindowCommand,
          ]
        : []),
      {
        id: 'view.immersive',
        section: 'view',
        label: defaultT(immersive.value ? 'books.exitImmersive' : 'books.immersive'),
        icon: 'fullscreen',
        enabled: immersive.value || ready.value,
        checked: immersive.value,
        invoke: () => setImmersive(!immersive.value),
      },
    ];
  },
  () => current.value?.id,
  () => (current.value ? bookTitle.value : undefined),
);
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
      <div class="collection-workspace">
        <aside class="shelf-nav" :aria-label="defaultT('books.library')">
          <div class="shelf-identity">
            <AppIcon name="books" size="26px" />
            <h2>{{ defaultT('books.library') }}</h2>
          </div>
          <button
            class="meowv-os-control-glow"
            :aria-pressed="!recent"
            @click="
              recent = false;
              catalogOpen = false;
            "
          >
            {{ defaultT('books.all') }} <small>{{ shelf.rows.length }}</small>
          </button>
          <button
            class="meowv-os-control-glow"
            :aria-pressed="recent"
            @click="
              recent = true;
              catalogOpen = false;
            "
          >
            {{ defaultT('books.recent') }} <small>{{ recentCount }}</small>
          </button>
        </aside>
        <main class="collection">
          <header class="shelf-tools">
            <button
              class="meowv-os-control-glow"
              :aria-pressed="catalogOpen"
              @click="catalogOpen = !catalogOpen"
            >
              {{ defaultT(catalogOpen ? 'books.back' : 'books.builtin') }}
            </button>
            <input
              type="search"
              v-model="query"
              :aria-label="defaultT('books.search')"
              :placeholder="defaultT('books.search')"
            /><select v-if="!recent" v-model="sort" :aria-label="defaultT('books.sort')">
              <option value="added">{{ defaultT('books.added') }}</option>
              <option value="name">{{ defaultT('books.bookTitle') }}</option></select
            ><button
              v-if="shelf.rows.length || recent || query"
              class="meowv-os-secondary-button"
              @click="files.pick()"
            >
              {{ defaultT('books.import') }}
            </button>
          </header>
          <div v-if="catalogOpen" class="shelf-scroll">
            <button class="meowv-os-secondary-button" :disabled="fetching" @click="refreshCatalog">
              {{ defaultT(fetching ? 'books.opening' : 'books.loadCatalog') }}
            </button>
            <div class="shelf">
              <button
                v-for="name in [sample, ...catalogNames].filter((s) =>
                  s.toLowerCase().includes(query.trim().toLowerCase()),
                )"
                :key="name"
                :disabled="fetching"
                @click="openBuiltin(name)"
              >
                <UiIcon name="book-open" :size="40" /><b>{{ name }}</b>
              </button>
            </div>
          </div>
          <div v-else-if="rows.length" class="shelf-scroll">
            <button
              v-if="continuation"
              class="continue-book meowv-os-control-glow"
              @click="resumeBook(continuation)"
            >
              <Cover
                :image="continuation.format === 'txt' ? undefined : continuation.cover"
                :title="continuation.title"
                :format="continuation.format"
              />
              <span>
                <small>{{ defaultT('books.continue') }}</small>
                <b :title="continuation.title">{{ continuation.title }}</b>
                <small
                  >{{
                    defaultT('books.resumeProgress', {
                      progress: Math.round(continuation.progress * 100),
                    })
                  }}{{
                    continuation.handle || continuation.builtin
                      ? defaultT(continuation.builtin ? 'books.builtin' : 'books.local')
                      : defaultT('books.pickAgain')
                  }}</small
                >
              </span>
              <UiIcon name="chevron-right" :size="18" />
            </button>
            <div class="shelf">
              <button
                v-for="b in rows"
                :key="b.id"
                @click="resumeBook(b)"
                @contextmenu.prevent.stop="openBookMenu(b, $event)"
              >
                <Cover
                  :image="b.format === 'txt' ? undefined : b.cover"
                  :title="b.title"
                  :format="b.format"
                /><b :title="b.title">{{ b.title }}</b
                ><small>{{ b.author || b.format.toUpperCase() }}</small
                ><small
                  >{{ Math.round(b.progress * 100) }}%
                  {{
                    b.handle || b.builtin
                      ? defaultT(b.builtin ? 'books.builtin' : 'books.local')
                      : defaultT('books.pickAgain')
                  }}</small
                >
              </button>
            </div>
          </div>
          <AppContentState
            v-else
            class="shelf-state"
            kind="empty"
            :icon="query ? 'search' : 'book-open'"
            :label="
              defaultT(query ? 'books.empty' : recent ? 'books.noRecent' : 'books.emptyTitle')
            "
            :detail="query || recent ? undefined : defaultT('books.emptyHint')"
            :action-label="query || recent ? undefined : defaultT('books.pick')"
            @action="files.pick()"
          />
        </main>
      </div>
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
      <header v-if="!immersive && (!inWindow || ready || layout)" class="reader-tools">
        <button
          v-if="engine && ready && !textMode"
          class="meowv-os-control-glow"
          @click="toggleCover"
        >
          {{ defaultT(closed ? 'books.openCover' : 'books.closeCover') }}
        </button>
        <button v-if="!inWindow" class="meowv-os-control-glow" @click="returnToShelf">
          {{ defaultT('books.shelf') }}
        </button>
        <b v-if="!inWindow" class="reader-title" :title="current.title">{{ current.title }}</b>
        <button
          v-if="!inWindow && ((ready && chapters.length) || layout)"
          ref="tocTrigger"
          :disabled="!ready || !chapters.length"
          class="meowv-os-control-glow"
          :aria-expanded="toc"
          :aria-controls="toc ? tocId : undefined"
          @click="toggleToc"
        >
          {{ defaultT('books.toc') }}
        </button>
        <button
          v-if="ready || layout"
          ref="layoutTrigger"
          class="meowv-os-control-glow"
          :aria-expanded="layout"
          :aria-controls="layout ? layoutId : undefined"
          @click="toggleLayout"
        >
          {{ defaultT('books.layout') }}
        </button>
        <button
          v-if="ready && provider?.pageText"
          class="meowv-os-control-glow"
          :aria-pressed="textMode"
          @click="textMode = !textMode"
        >
          {{ defaultT('books.textMode') }}
        </button>
        <button
          v-if="ready || layout"
          ref="immersiveTrigger"
          :disabled="!ready"
          class="meowv-os-control-glow"
          @click="setImmersive(true)"
        >
          {{ defaultT('books.immersive') }}
        </button>
      </header>
      <div v-if="immersive" class="immersive-tools">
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
          :inert="textMode || undefined"
          class="canvas"
          :class="{ 'flat-gestures': flatGestures }"
          :style="{ '--zoom': zoom }"
          @pointerdown="startTurn"
          @pointerup="endTurn"
          @pointercancel="touchStart = undefined"
        ></div>
        <article
          v-if="textMode && ready"
          ref="textHost"
          tabindex="0"
          class="page-text"
          :style="{
            background: themeColors(profile.theme).background,
            color: themeColors(profile.theme).foreground,
            fontSize: profile.fontSize + 'px',
            lineHeight: profile.lineHeight,
            fontFamily: profile.fontFamily === 'serif' ? 'serif' : 'var(--font-system)',
          }"
          :aria-label="position.label"
          :aria-busy="!textContent"
        >
          {{ textContent || defaultT('books.readingText') }}
        </article>
        <AppContentState
          v-if="busy || error"
          class="reader-state"
          :kind="error ? 'error' : 'loading'"
          :label="error || busy"
          :action-label="defaultT('books.back')"
          @action="returnToShelf"
        />
        <div
          v-if="toc && ready"
          :id="tocId"
          ref="tocPanel"
          class="reader-panel chapters meowv-os-scrollbar"
          role="region"
          :aria-label="defaultT('books.toc')"
        >
          <h3>{{ defaultT('books.toc') }}</h3>
          <button
            v-for="(c, i) in chapters"
            :key="i"
            :aria-current="currentChapter === i ? 'location' : undefined"
            :title="c.label"
            :style="{ paddingInlineStart: 12 + Math.min(8, c.depth) * 14 + 'px' }"
            class="meowv-os-control-glow"
            @click="jump(c.locator)"
          >
            <span>{{ c.label }}</span>
          </button>
        </div>
        <section
          v-if="layout && !immersive"
          :id="layoutId"
          ref="layoutPanel"
          class="reader-panel layout-panel meowv-os-scrollbar"
          data-ignore-space-lock
          role="region"
          :aria-label="defaultT('books.layout')"
        >
          <h3>{{ defaultT('books.layout') }}</h3>
          <fieldset v-if="kind === 'reflowable'">
            <legend>{{ defaultT('books.textLayout') }}</legend>
            <label
              >{{ defaultT('books.theme') }}
              <select v-model="appearance" @change="reload">
                <option value="system">{{ defaultT('books.system') }}</option>
                <option value="paper">{{ defaultT('books.light') }}</option>
                <option value="night">{{ defaultT('books.dark') }}</option>
                <option value="warm">{{ defaultT('books.warm') }}</option>
              </select>
            </label>
            <label
              >{{ defaultT('books.font')
              }}<select v-model="profile.fontFamily" @change="typography">
                <option v-for="name in ['publisher', 'serif', 'sans']" :key="name" :value="name">
                  {{ defaultT('books.' + name) }}
                </option>
              </select></label
            >
            <label
              >{{ defaultT('books.margin') }} · {{ profile.pageMargin }}%<input
                type="range"
                min="5"
                max="18"
                v-model.number="profile.pageMargin"
                @change="typography"
            /></label>
            <label
              >{{ defaultT('books.fontSize') }}
              <input
                type="number"
                min="14"
                max="28"
                v-model.number="profile.fontSize"
                @change="typography"
              />
            </label>
            <label
              >{{ defaultT('books.spacing') }}
              <select v-model.number="profile.lineHeight" @change="typography">
                <option v-for="n in [1.4, 1.75, 2]" :key="n">{{ n }}</option>
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>{{ defaultT('books.pageLayout') }}</legend>
            <div class="view-actions">
              <button
                class="meowv-os-control-glow"
                :disabled="!ready"
                @click="singlePreference = !single"
              >
                {{ single ? defaultT('books.spread') : defaultT('books.single') }}
              </button>
              <button
                v-for="step in [-0.2, 0.2]"
                :key="step"
                class="meowv-os-control-glow"
                :disabled="!ready"
                @click="
                  engine ? engine.zoomBy(step) : (zoom = Math.max(1, Math.min(3, zoom + step)))
                "
              >
                {{ step > 0 ? defaultT('documents.zoomIn') : defaultT('documents.zoomOut') }}
              </button>
            </div>
          </fieldset>
        </section>
      </div>
      <footer v-if="!immersive && ready" class="paging">
        <span
          class="reading-chapter truncate"
          v-if="chapters[currentChapter]"
          :title="progressLabel"
          >{{ chapters[currentChapter].label }}</span
        >
        <button
          class="meowv-os-control-glow"
          ref="previousTrigger"
          :disabled="!canPrevious"
          @click="turnPage(false)"
        >
          {{ defaultT('picker.previous') }}</button><input
          class="paging-progress"
          type="range"
          :aria-label="defaultT('books.progress')"
          :aria-valuetext="progressLabel"
          :title="progressLabel"
          :min="1"
          :max="count"
          :value="page"
          @change="navigate(Number(($event.target as HTMLInputElement).value))"
        />
        <input
          class="page-number"
          type="number"
          min="1"
          :max="count"
          :value="page"
          :aria-label="defaultT('books.jump')"
          :title="defaultT('books.jump')"
          @change="jumpNumber"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
        <span role="status" :title="progressLabel" :aria-label="progressLabel">{{
          position.text
        }}</span><button
          ref="nextTrigger"
          class="meowv-os-control-glow"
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
  font-size: var(--text-control-size);
  color: var(--text);
  outline: none;
}
.library {
  container: book-window / inline-size;
}
main {
  flex: 1;
  flex-direction: column;
  background: var(--surface);
}
.collection-workspace {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.shelf-nav {
  display: flex;
  flex: 0 0 180px;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  background: var(--meowv-os-tile);
  border-inline-end: 1px solid var(--meowv-os-divider);
}
.shelf-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding-inline: 8px;
}
.shelf-identity h2 {
  font-size: var(--text-control-size);
  font-weight: var(--font-weight-semibold);
}
.shelf-nav small {
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.shelf-nav button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 40px;
  text-align: start;
  padding: 0 10px;
}
.shelf-nav button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
  font-weight: 600;
}
:where(.shelf-nav, .reader-tools, .reader-panel, .paging) button {
  border-radius: var(--radius-control-compact);
}
.shelf-tools,
.reader-tools,
.paging {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px;
  min-height: 48px;
  flex: none;
}
.shelf-tools,
.reader-tools {
  border-block-end: 1px solid var(--meowv-os-divider);
}
.shelf-tools :is(input, select),
.reader-panel :is(input, select) {
  border-radius: var(--radius-control-compact);
  padding: 0 8px;
  min-height: 32px;
  background: var(--meowv-os-input-bg);
  color: inherit;
}
.shelf-tools input {
  flex: 1;
  min-width: 64px;
}
.shelf-tools button,
.reader-tools button,
.paging button,
.view-actions button {
  min-height: var(--control-size-compact);
  padding-inline: 8px;
  white-space: nowrap;
}
.reader-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-body-size);
  font-weight: 600;
}
.paging {
  border-block-start: 1px solid var(--meowv-os-divider);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.reading-chapter {
  max-width: 25%;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
}
@container book-window (max-width:580px) {
  .reading-chapter {
    display: none;
  }
}
.page-number {
  width: 6ch;
  min-width: 0;
  appearance: textfield;
  border-radius: var(--radius-control-compact);
  background: var(--meowv-os-input-bg);
  padding: 5px;
  text-align: center;
}
.page-number::-webkit-inner-spin-button {
  appearance: none;
}
.paging-progress {
  flex: 1;
  min-width: 2rem;
  min-height: 24px;
}
.paging button:focus-visible {
  background: var(--meowv-os-focus);
}
.shelf-scroll,
.shelf-state {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.shelf-scroll {
  padding: 12px 16px 16px;
  scrollbar-gutter: stable;
}
.continue-book {
  display: grid;
  width: 100%;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: 76px;
  margin-bottom: 12px;
  padding: 8px 12px;
  text-align: start;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 10px;
}
.continue-book > span:nth-child(2) {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.continue-book :deep(.book-cover) {
  width: 42px;
}
.continue-book :deep(.book-cover > b) {
  display: none;
}
.continue-book small,
.shelf small {
  font-size: var(--text-caption-size);
  color: var(--text-muted);
}
.continue-book b,
.shelf b {
  font-size: var(--text-body-size);
  font-weight: 600;
}
.continue-book b,
.shelf b,
.shelf small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shelf {
  display: grid;
  grid-template-columns: repeat(
    auto-fill,
    minmax(min(100%, max(142px, calc((100% - 36px) / 4))), 1fr)
  );
  gap: 12px;
  max-inline-size: 900px;
}
.shelf button {
  display: grid;
  align-content: start;
  text-align: start;
  min-width: 0;
  gap: 3px;
  padding: 8px;
  border-radius: 10px;
  background: transparent;
}
.shelf button:hover {
  background: var(--meowv-os-hover);
}
.shelf button:focus-visible {
  background: var(--meowv-os-focus);
}
.shelf :deep(.book-cover) {
  width: 100%;
  max-height: 260px;
  margin-bottom: 4px;
}
@container book-window (max-width: 580px) {
  .shelf-nav {
    flex-basis: 124px;
    padding: 6px;
  }
  .shelf-scroll {
    padding-inline: 10px;
  }
  .shelf-tools,
  .reader-tools,
  .paging {
    padding-inline: 8px;
    gap: 4px;
  }
}
@container book-window (max-width: 475px) {
  .shelf-nav {
    position: relative;
    flex-basis: 110px;
  }
  .shelf-identity :deep(svg),
  .shelf-identity :deep(img) {
    display: none;
  }
  .shelf-tools {
    flex-wrap: wrap;
  }
  .shelf-tools input {
    flex-basis: 100%;
  }
}
@container book-window (max-width: 420px) {
  .collection-workspace {
    flex-direction: column;
  }
  .shelf-nav {
    flex: none;
    flex-direction: row;
    padding: 4px 8px;
    border-inline-end: 0;
  }
  .shelf-identity {
    margin-inline-end: auto;
  }
  .shelf-nav button {
    min-width: 78px;
  }
  .shelf-tools {
    flex-wrap: nowrap;
  }
  .shelf-tools input {
    flex-basis: auto;
  }
  .reader-tools button,
  .paging button {
    padding-inline: 7px;
  }
}
.page-text {
  position: absolute;
  inset: 0;
  overflow: auto;
  user-select: text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;

  padding: 24px max(20px, calc((100% - 66ch) / 2));
  color: var(--text);
  background: var(--surface);
}
.page-text:focus-visible {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -3px;
}
.reader-tools button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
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
.reader-panel {
  position: absolute;
  z-index: 1;
  top: 8px;
  right: 8px;
  max-height: calc(100% - 16px);
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 12px;
  padding: 10px;
  background: var(--surface);
}
.chapters {
  width: min(238px, 72%);
}
.reader-panel h3 {
  font-size: var(--text-control-size);
  font-weight: 600;
  margin: 0 0 6px;
  padding-inline: 4px;
}
.chapters button {
  display: grid;
  align-items: center;
  width: 100%;
  min-height: 36px;
  padding: 4px 8px;
  text-align: start;
}
.chapters button span {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.chapters button[aria-current='location'] {
  background: var(--meowv-os-selected);
  font-weight: 600;
}
.chapters button[aria-current='location']:focus-visible {
  background: var(--meowv-os-focus);
  box-shadow: inset 0 0 0 1px var(--meowv-os-accent);
}
.layout-panel {
  width: min(264px, calc(100% - 16px));
}
.layout-panel fieldset {
  display: grid;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding-block: 4px;
}
.layout-panel fieldset + fieldset {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--meowv-os-divider);
}
.layout-panel legend {
  font-size: var(--text-caption-size);
  font-weight: 600;
  color: var(--text-muted);
}
.layout-panel label {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 104px;
  align-items: center;
  gap: 8px;
  min-height: 34px;
}
.view-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.layout-panel :is(select, input):focus-visible,
.shelf-tools :is(select, input):focus-visible {
  background: var(--meowv-os-focus);
}
@media (any-pointer: coarse) {
  .reader-tools,
  .paging {
    padding-block: 3px;
  }
  .shelf-nav button,
  .shelf-tools :is(button, select, input),
  .reader-tools button,
  .paging button,
  .chapters button,
  .layout-panel :is(button, select, input) {
    min-height: var(--control-size-touch);
  }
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

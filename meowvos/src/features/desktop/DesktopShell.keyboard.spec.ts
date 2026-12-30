import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WindowFiles } from '@/contracts/files';
import type { PreviewSource } from '@/contracts/files';
import { defineComponent, h, nextTick, onUnmounted, type PropType } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { defaultT } from '@/i18n';
import { clearToasts, dismissToast, toastItems } from '@/shared/composables/useToast';
import { ApiClient, setApiClient } from '@/core/api/client';
import type { DesktopItem } from '@/domain/desktop';
import type { Note, NoteAttachment, NoteCanvasState, NotesPreferences } from '@/domain/note';
import {
  APPS_APP_ID,
  EXPLORE_APP,
  NOTES_APP,
  SETTINGS_APP,
  SETTINGS_APP_ID,
  SYSTEM_APPS,
  WALLPAPER_APP,
  WIDGETS_APP,
  WIDGETS_APP_ID,
} from '@/domain/systemApps';
import DesktopShell from './DesktopShell.vue';
import { useDesktopStore } from './stores/desktop';
import { useWindowsStore } from '@/app/windows/windows';
import { featureWindow } from '@/app/registry';
import { dateTimeInputIso } from '@/features/widgets';
import { usePreferencesStore } from '@/features/preferences';
import { useNotesStore } from '@/features/notes';
import { useAuthStore } from '@/features/account';
import { meowvOSApi } from '@/core/api';
import { SPACE_LOCK_CONFIRM_MS, SPACE_LOCK_HOLD_MS, SPACE_LOCK_SETTLE_MS } from './shell/spaceLock';

vi.mock('../notes/services/repository', async (importOriginal) => {
  const original = await importOriginal<{ NoteConflict: new () => Error }>();
  return {
    ...original,
    createNotesRepository: () => {
      const data: ReturnType<ReturnType<typeof useNotesStore>['snapshot']> = {
        notes: [],
        attachments: [],
        canvas: [],
        preferences: undefined,
      };
      return {
        load: async () => structuredClone(data),
        create: async (note: Note, state: NoteCanvasState) => {
          data.notes.push(note);
          data.canvas.push(state);
        },
        discardEmpty: async (id: string) => {
          data.notes = data.notes.filter((note) => note.id !== id);
          data.canvas = data.canvas.filter((state) => state.noteId !== id);
        },
        save: async (note: Note, expected: number, attachments: readonly NoteAttachment[]) => {
          const index = data.notes.findIndex((item) => item.id === note.id);
          if (data.notes[index]?.revision !== expected) throw new original.NoteConflict();
          data.notes[index] = note;
          data.attachments.push(...attachments);
        },
        layout: async (states: readonly NoteCanvasState[]) => {
          data.canvas = [
            ...data.canvas.filter((state) => !states.some((item) => item.noteId === state.noteId)),
            ...states,
          ];
        },
        preferences: async (value: NotesPreferences) => {
          data.preferences = value;
        },
        purge: async () => undefined,
        merge: async () => undefined,
      };
    },
  };
});

const noteReference = 'd1111111-0000-4000-8000-000000000001';
function noteTile(id: string, noteId = noteReference): DesktopItem {
  return {
    id,
    type: 'widget',
    title: 'StickyNote',
    widgetType: 'stickyNote',
    widgetConfig: { widgetType: 'stickyNote', mode: 'single', noteId },
  };
}

let desktop: VueWrapper | undefined;

function link(id: string): DesktopItem {
  return { id, title: id, type: 'link', url: `https://example.test/${id}` };
}

function mountDesktop(pages: DesktopItem[][]) {
  const pinia = createPinia();
  const store = useDesktopStore(pinia);
  useNotesStore(pinia).bindScope('notes-' + crypto.randomUUID());
  store.restoreStorage(null, { layout: { pages }, pendingSync: false });
  const wrapper = mount(DesktopShell, {
    attachTo: document.body,
    global: { plugins: [pinia], provide: { [BOOT_RESULT_KEY as symbol]: undefined } },
  });
  desktop = wrapper;
  return { store, wrapper, pinia };
}

function tile(wrapper: VueWrapper, id: string): HTMLElement {
  return wrapper.get<HTMLElement>(`[data-item-id="${id}"]`).element;
}

function tileSlot(element: HTMLElement): CSSStyleDeclaration {
  return (element instanceof HTMLButtonElement ? element.parentElement! : element).style;
}

async function press(key: string, options: KeyboardEventInit = {}): Promise<boolean> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  document.activeElement?.dispatchEvent(event);
  await nextTick();
  return event.defaultPrevented;
}

/** 窗口内容是异步组件，默认 1 秒等待在整文件顺序执行时不够用。 */
function waitFor<T>(
  callback: () => T,
  options?: { timeout?: number; interval?: number },
): Promise<T> {
  return vi.waitFor(callback, { timeout: 5_000, ...options });
}

beforeEach(() => {
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os' }));
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const area = this.closest('[data-folder-panel], [data-page-drop]');
    const tiles = [...(area?.querySelectorAll('[data-item-id]') ?? [])];
    return new DOMRect(Math.max(0, tiles.indexOf(this)) * 100, 0, 80, 80);
  });
});

afterEach(() => {
  desktop?.unmount();
  desktop = undefined;
  clearToasts();
  setApiClient(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('navigates the original slots after keyed tiles move and returns to the source without saving', async () => {
  const { store, wrapper } = mountDesktop([['Google', 'YouTube', 'GitHub', 'Bilibili'].map(link)]);
  const original = store.layout;
  const google = tile(wrapper, 'Google');
  const target = () => wrapper.get('[role="status"]').text();
  google.focus();
  await press(' ');

  await press('ArrowRight');
  expect(target()).toContain('目标：YouTube');
  expect(tileSlot(google).gridColumn).toBe('2 / span 1');
  await press('ArrowRight');
  expect(target()).toContain('目标：GitHub');
  expect(tileSlot(google).gridColumn).toBe('3 / span 1');
  await press('ArrowRight');
  expect(target()).toContain('目标：Bilibili');
  expect(tileSlot(google).gridColumn).toBe('4 / span 1');

  await press('ArrowLeft');
  await press('ArrowLeft');
  await press('ArrowLeft');
  expect(target()).toContain('目标：Google');
  expect(google.getBoundingClientRect().left).toBe(0);
  await press('Enter');
  expect(store.layout).toBe(original);
  expect(store.canRollback).toBe(false);
  expect(document.activeElement).toBe(google);
});

it('cancels the preview and restores focus when the viewport size changes', async () => {
  const { store, wrapper } = mountDesktop([['Google', 'YouTube', 'GitHub'].map(link)]);
  const original = store.layout;
  const google = tile(wrapper, 'Google');
  google.focus();
  await press(' ');
  await press('ArrowRight');
  expect(tileSlot(google).gridColumn).toBe('2 / span 1');

  vi.stubGlobal('innerWidth', 400);
  window.dispatchEvent(new Event('resize'));
  await nextTick();

  expect(google.getBoundingClientRect().left).toBe(0);
  expect(wrapper.find('[role="status"]').exists()).toBe(false);
  expect(document.activeElement).toBe(google);
  expect(store.layout).toBe(original);
  expect(store.canRollback).toBe(false);
});

function mountReflowDesktop(items?: DesktopItem[]) {
  vi.stubGlobal('innerWidth', 800);
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.hasAttribute('data-drag-grid')) return new DOMRect(48, 60, 704, 300);
    const style = tileSlot(this);
    const col = parseInt(style.gridColumn);
    const row = parseInt(style.gridRow);
    if (!col || !row) return new DOMRect(0, 0, 80, 80);
    const cols = Number(style.gridColumn.split('span ')[1]);
    const rows = Number(style.gridRow.split('span ')[1]);
    return new DOMRect(
      48 + (col - 1) * 122,
      60 + (row - 1) * 100,
      cols * 122 - 28,
      rows * 100 - 28,
    );
  });
  const widget: DesktopItem = {
    id: 'Clock',
    type: 'widget',
    title: 'Clock',
    widgetType: 'clock',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const icons = ['A', 'B', 'C', 'D'].map((id, index) => ({
    ...link(id),
    position: { col: 3 + (index % 2), row: Math.floor(index / 2) },
  }));
  const { store, wrapper, pinia } = mountDesktop([items ?? [widget, ...icons], [...SYSTEM_APPS]]);
  const page = wrapper.get('[data-page-drop="0"]').element;
  const previousHit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => page });
  afterReflowTest = () => {
    if (previousHit) Object.defineProperty(document, 'elementFromPoint', previousHit);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  };
  const dispatch = (
    type: string,
    col: number,
    target: EventTarget = window,
    offset = 10,
    y = 70,
  ) => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        clientX: 48 + col * 122 + offset,
        clientY: y,
      }),
    );
  };
  return { store, wrapper, dispatch, pinia };
}

let afterReflowTest: (() => void) | undefined;
afterEach(() => {
  afterReflowTest?.();
  afterReflowTest = undefined;
});

it('previews the full widget footprint and commits only the last pointer position', async () => {
  const { store, wrapper, dispatch } = mountReflowDesktop();
  const previous = store.layout;
  dispatch('pointerdown', 0, tile(wrapper, 'Clock'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(tileSlot(tile(wrapper, 'A')).gridColumn).toBe('1 / span 1'));
  expect(tileSlot(tile(wrapper, 'D')).gridColumn).toBe('2 / span 1');
  expect(wrapper.get('[data-grid-drop]').attributes('style')).toContain('left: 366px');
  expect(store.layout).toBe(previous);

  dispatch('pointermove', 3, window, 10 + 122 * 0.52);
  await new Promise(requestAnimationFrame);
  expect(wrapper.get('[data-grid-drop]').attributes('style')).toContain('left: 366px');

  dispatch('pointerup', 4);
  await nextTick();
  const positions = Object.fromEntries(
    store.layout.pages[0]!.map((item) => [item.id, item.position]),
  );
  expect(positions.Clock).toEqual({ col: 4, row: 0 });
  expect(positions.A).toEqual({ col: 3, row: 0 });
  expect(positions.D?.col).toBeLessThan(2);
  expect(store.rollback()).toBe(true);
  expect(store.layout).toEqual(previous);
  expect(store.canRollback).toBe(false);
});

it.each([
  ['music', '.media-widget-art', '/music/recommendations'],
  ['radio', '.media-widget-text', '/json/stations/search'],
] as const)(
  'drags a compact %s widget without opening its app',
  async (source, handle, endpoint) => {
    const fetchMock = vi.fn(async (request: RequestInfo | URL) => {
      const url = String(request);
      if (url.includes(endpoint))
        return source === 'music' ? Response.json({ items: [] }) : Response.json([]);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    setApiClient(new ApiClient({ baseUrl: '/api/v1/os', fetchImpl: fetchMock }));
    const item: DesktopItem = {
      id: source,
      title: source,
      type: 'widget',
      widgetType: source,
      widgetSize: 'small',
      position: { col: 0, row: 0 },
    };
    const { store, wrapper, dispatch } = mountReflowDesktop([item]);
    const control = await waitFor(() =>
      wrapper.get<HTMLButtonElement>(`[data-item-id="${source}"] ${handle}`),
    );
    const primary = wrapper.get('.media-widget-transport .media-transport-primary').element;

    dispatch('pointerdown', 0, primary);
    dispatch('pointermove', 3);
    dispatch('pointerup', 3);
    expect(store.layout.pages[0]?.find(({ id }) => id === source)?.position).toEqual({
      col: 0,
      row: 0,
    });

    dispatch('pointerdown', 0, control.element);
    dispatch('pointermove', 3);
    await waitFor(() => expect(wrapper.find('[data-drag-preview]').exists()).toBe(true));
    dispatch('pointerup', 3);
    control.element.click();
    await nextTick();
    expect(store.layout.pages[0]?.find(({ id }) => id === source)?.position).toEqual({
      col: 3,
      row: 0,
    });
    expect(wrapper.find(`[data-window-id="${source}"]`).exists()).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 0));
    dispatch('pointerdown', 3, control.element);
    dispatch('pointerup', 3);
    control.element.click();
    await waitFor(() => expect(wrapper.find(`[data-window-id="${source}"]`).exists()).toBe(true));
  },
);

it('keeps a playing camera widget live when a drag is followed by the trailing click', async () => {
  const camera: DesktopItem = {
    id: 'camera',
    type: 'widget',
    title: '摄像头',
    widgetType: 'camera',
    widgetSize: 'large',
    position: { col: 0, row: 0 },
  };
  const { store, wrapper, dispatch, pinia } = mountReflowDesktop([camera]);
  useAuthStore(pinia).$patch({ profile: { id: 'test' }, status: 'authenticated' });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(meowvOSApi.camera, 'access').mockResolvedValue({
    status: 'authorized',
    authorized: true,
    serviceAvailable: true,
  });
  vi.spyOn(meowvOSApi.camera, 'devices').mockResolvedValue([
    { deviceFingerprint: '012345abcdef', displayName: '客厅', model: 'test', isOnline: true },
  ]);
  const release = vi.fn(async () => {});
  vi.spyOn(meowvOSApi.camera, 'start').mockResolvedValue({
    initial: { status: 'ready', audioAvailable: true },
    release,
    playlist: '',
    status: vi.fn(),
    fastHlsEnabled: false,
  } as Awaited<ReturnType<typeof meowvOSApi.camera.start>>);
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

  const toggle = await waitFor(() => wrapper.get('[data-item-id="camera"] .toggle'));
  await toggle.trigger('click');
  const video = await waitFor(() => wrapper.get('[data-item-id="camera"] video'));
  await video.trigger('playing');
  await nextTick();
  expect(wrapper.get('[data-item-id="camera"] .camera-card').classes()).toContain('live');

  dispatch('pointerdown', 0, tile(wrapper, 'camera'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(wrapper.find('[data-drag-preview]').exists()).toBe(true));
  dispatch('pointerup', 3);
  // 浏览器在 pointerup 后补发 click，命中铺满卡片的打开预览按钮。
  wrapper.get<HTMLElement>('[data-item-id="camera"] .open-video').element.click();
  await nextTick();
  expect(store.layout.pages[0]?.find(({ id }) => id === 'camera')?.position?.col).toBeGreaterThan(
    0,
  );
  expect(wrapper.get('[data-item-id="camera"] .camera-card').classes()).toContain('live');
  expect(wrapper.get('[data-item-id="camera"] header').text()).toBe('客厅');
  expect(release).not.toHaveBeenCalled();
  expect(wrapper.find('[data-window-id="camera"]').exists()).toBe(false);
});

it('renders the real widget card in the pointer drag preview', async () => {
  const calculator: DesktopItem = {
    id: 'Calculator',
    type: 'widget',
    title: 'Calculator',
    widgetType: 'calculator',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const { wrapper, dispatch } = mountReflowDesktop([calculator]);
  await waitFor(() =>
    expect(wrapper.find('[data-item-id="Calculator"] .calculator-widget').exists()).toBe(true),
  );
  dispatch('pointerdown', 0, tile(wrapper, 'Calculator'));
  dispatch('pointermove', 2);
  await waitFor(() =>
    expect(
      wrapper
        .find('[data-drag-preview] [data-widget-body="calculator"] .calculator-widget')
        .exists(),
    ).toBe(true),
  );
  expect(wrapper.find('[data-drag-preview] [data-item-id]').exists()).toBe(false);
});

it('freezes live weather and swaps only the two aligned cards without staging a cascade', async () => {
  const reading = {
    city: '武汉',
    temperature: 0,
    unit: 'C' as const,
    condition: '晴',
    icon: '☀️',
    humidity: 64,
    windSpeed: 2.4,
    feelsLike: -2,
    low: -3,
    high: 5,
    updatedAt: Date.now(),
    stale: false,
  };
  const weather = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(reading)
    .mockResolvedValue({ ...reading, temperature: 2 });
  const fetchMock = vi.fn(async () => Response.json({ items: [] }));
  vi.stubGlobal('fetch', fetchMock);
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os', fetchImpl: fetchMock }));
  const cards = ['calendar', 'music', 'weather'] as const;
  const { store, wrapper, dispatch } = mountReflowDesktop(
    cards.map((widgetType, index) => ({
      id: widgetType,
      title: widgetType,
      type: 'widget',
      widgetType,
      widgetSize: 'medium',
      position: { col: index * 2, row: 0 },
    })),
  );
  const source = tile(wrapper, 'weather');
  const slots = () =>
    cards.map((id) => {
      const { gridColumn, gridRow } = tileSlot(tile(wrapper, id));
      return [gridColumn, gridRow];
    });
  const original = slots();
  const previous = store.layout;
  await waitFor(() => expect(source.textContent).toContain('0°C'));
  const text = source.textContent;
  expect(text).toContain('武汉');
  dispatch('pointerdown', 4, source);
  dispatch('pointermove', 3);
  await new Promise(requestAnimationFrame);
  await nextTick();
  expect(wrapper.find('[data-grid-drop]').exists()).toBe(true);
  expect(slots()).toEqual(original);
  const ghost = wrapper.get('[data-drag-preview] [data-widget-body="weather"]');
  expect(ghost.element.textContent).toBe(text);
  expect(weather).toHaveBeenCalledTimes(1);

  dispatch('pointermove', 2);
  await waitFor(() => expect(slots()).toEqual([original[0], original[2], original[1]]));
  window.dispatchEvent(new Event('online'));
  await waitFor(() => expect(source.textContent).toContain('2°C'));
  expect(ghost.element.textContent).toBe(text);
  expect(weather).toHaveBeenCalledTimes(2);
  const preview = slots();
  expect(store.layout).toBe(previous);
  dispatch('pointerup', 2);
  await nextTick();
  expect(slots()).toEqual(preview);
  expect(wrapper.find('[data-drag-preview]').exists()).toBe(false);
  expect(store.rollback()).toBe(true);
  expect(store.layout).toEqual(previous);
});

it('cancels a pending widget reflow and commits the same mixed-size geometry after a stable hover', async () => {
  const { store, wrapper, dispatch } = mountReflowDesktop();
  const previous = store.layout;
  const slots = () =>
    ['Clock', 'A', 'B', 'C', 'D'].map((id) => {
      const { gridColumn, gridRow } = tileSlot(tile(wrapper, id));
      return [gridColumn, gridRow];
    });
  const original = slots();
  dispatch('pointerdown', 0, tile(wrapper, 'Clock'));
  dispatch('pointermove', 3);
  await new Promise(requestAnimationFrame);
  await nextTick();
  expect(wrapper.find('[data-grid-drop]').exists()).toBe(true);
  expect(slots()).toEqual(original);
  dispatch('pointercancel', 3);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(slots()).toEqual(original);
  expect(store.layout).toBe(previous);
  expect(store.canRollback).toBe(false);

  dispatch('pointerdown', 0, tile(wrapper, 'Clock'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(tileSlot(tile(wrapper, 'A')).gridColumn).toBe('1 / span 1'));
  const preview = slots();
  dispatch('pointerup', 3);
  await nextTick();
  expect(slots()).toEqual(preview);
  expect(store.canRollback).toBe(true);
});

it('restores the preview on Escape and rejects a drop after an external update', async () => {
  const { store, wrapper, dispatch } = mountReflowDesktop();
  const previous = store.layout;
  dispatch('pointerdown', 0, tile(wrapper, 'Clock'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(tileSlot(tile(wrapper, 'D')).gridColumn).toBe('2 / span 1'));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  await nextTick();
  expect(tileSlot(tile(wrapper, 'D')).gridColumn).toBe('5 / span 1');
  expect(store.layout).toBe(previous);
  expect(store.canRollback).toBe(false);

  dispatch('pointerdown', 0, tile(wrapper, 'Clock'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(wrapper.find('[data-grid-drop]').exists()).toBe(true));
  store.replaceLayout({ pages: [[link('Synced')]] }, 'sync');
  const replacement = store.layout;
  dispatch('pointerup', 3);
  await nextTick();
  expect(store.layout).toBe(replacement);
  expect(wrapper.find('[data-grid-drop]').exists()).toBe(false);
  expect(store.rollback()).toBe(true);
  expect(store.layout).toEqual(previous);
  expect(store.canRollback).toBe(false);
});

it('reflows the same multi-cell footprint when moving with the keyboard', async () => {
  const { store, wrapper } = mountReflowDesktop();
  const previous = store.layout;
  const widget = tile(wrapper, 'Clock');
  widget.focus();
  await press(' ', { shiftKey: true });
  await press('ArrowRight');
  expect(tileSlot(tile(wrapper, 'A')).gridColumn).toBe('1 / span 1');
  expect(store.layout).toBe(previous);
  await press('Enter');
  expect(store.layout.pages[0]?.find((item) => item.id === 'Clock')?.position).toEqual({
    col: 3,
    row: 0,
  });
  expect(document.activeElement).toBe(widget);
  expect(store.rollback()).toBe(true);
  expect(store.layout).toEqual(previous);
});

it('makes room at a folder edge and only merges after a sustained hold in the center', async () => {
  const folder: DesktopItem = {
    id: 'Folder',
    type: 'folder',
    title: 'Folder',
    children: [link('Inside')],
    position: { col: 3, row: 0 },
  };
  const { store, wrapper, dispatch } = mountReflowDesktop([
    { ...link('A'), position: { col: 0, row: 0 } },
    folder,
  ]);
  dispatch('pointerdown', 0, tile(wrapper, 'A'));
  dispatch('pointermove', 3);
  await waitFor(() => expect(tileSlot(tile(wrapper, 'Folder')).gridColumn).toBe('1 / span 1'));
  dispatch('pointerup', 3);
  await nextTick();
  expect(store.layout.pages[0]?.find((item) => item.id === 'A')?.position).toEqual({
    col: 3,
    row: 0,
  });
  expect(store.rollback()).toBe(true);
  await nextTick();

  dispatch('pointerdown', 0, tile(wrapper, 'A'), 47, 96);
  dispatch('pointermove', 3, window, 47, 96);
  await waitFor(() =>
    expect(tile(wrapper, 'Folder').hasAttribute('data-folder-drop-target')).toBe(true),
  );
  expect(tileSlot(tile(wrapper, 'Folder')).gridColumn).toBe('4 / span 1');
  dispatch('pointerup', 3, window, 47, 96);
  expect(
    store.layout.pages[0]?.find((item) => item.id === 'Folder')?.children?.map((item) => item.id),
  ).toEqual(['Inside', 'A']);
});

it('lets Escape cancel a folder child drag, then reorders and moves the child onto the desktop', async () => {
  const folder: DesktopItem = {
    id: 'folder',
    title: 'Folder',
    type: 'folder',
    children: ['Alpha', 'Beta', 'Gamma'].map(link),
  };
  const { store, wrapper } = mountDesktop([[folder]]);
  tile(wrapper, 'folder').focus();
  tile(wrapper, 'folder').click();
  await nextTick();

  tile(wrapper, 'Alpha').focus();
  await press(' ');
  await press('ArrowRight');
  await press('Escape');
  expect(wrapper.find('[data-folder-panel]').exists()).toBe(true);
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'));
  expect(store.layout.pages[0]?.[0]?.children?.map(({ id }) => id)).toEqual([
    'Alpha',
    'Beta',
    'Gamma',
  ]);

  await press(' ');
  await press('ArrowRight');
  await press('Enter');
  expect(store.layout.pages[0]?.[0]?.children?.map(({ id }) => id)).toEqual([
    'Beta',
    'Alpha',
    'Gamma',
  ]);
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'));

  await press(' ');
  await press('ArrowUp');
  expect(wrapper.get('[role="status"]').text()).toContain('目标：移出文件夹');
  await press('Enter');
  expect(wrapper.find('[data-folder-panel]').exists()).toBe(false);
  expect(store.layout.pages[0]?.map(({ id }) => id)).toEqual(['folder', 'Alpha']);
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'));
});

it('keeps keyboard drag within the current page', async () => {
  const folder: DesktopItem = {
    id: 'folder',
    type: 'folder',
    title: 'Folder',
    children: [link('Beta')],
  };
  const { store, wrapper } = mountDesktop([
    [link('Alpha'), link('First'), folder],
    [link('Second')],
  ]);
  tile(wrapper, 'First').focus();
  await press(' ');
  // 连续向右：没有邻居时停在当前页，不再落到第 2 页。
  await press('ArrowRight');
  await press('ArrowRight');
  await press('ArrowRight');
  expect(wrapper.get('[role="status"]').text()).not.toContain('第 2 页');
  await press('Escape');
  expect(store.currentPage).toBe(0);
  expect(store.layout.pages[0]?.some(({ id }) => id === 'First')).toBe(true);
  expect(store.layout.pages[1]?.some(({ id }) => id === 'First')).toBe(false);
});

it('leaves nested buttons alone and starts widget dragging with Shift+Space', async () => {
  const { wrapper } = mountDesktop([[noteTile('note')]]);
  const note = tile(wrapper, 'note');
  await waitFor(() => expect(note.querySelector('button')).toBeTruthy());
  const button = note.querySelector('button')!;
  button.focus();
  expect(await press(' ')).toBe(false);
  expect(note.getAttribute('aria-grabbed')).toBe('false');

  note.focus();
  expect(await press(' ', { shiftKey: true })).toBe(true);
  expect(note.getAttribute('aria-grabbed')).toBe('true');
  await press('Escape');
  expect(document.activeElement).toBe(note);

  await press(' ', { shiftKey: true });
  expect(note.getAttribute('aria-grabbed')).toBe('true');
  button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  await nextTick();
  expect(note.getAttribute('aria-grabbed')).toBe('false');
});

it.each([
  { detail: 1, navigate: false },
  { detail: 0, navigate: false },
  { detail: 1, navigate: true },
])(
  'restores folder focus after Escape (click detail $detail, keyboard navigation $navigate)',
  async ({ detail, navigate }) => {
    const { wrapper } = mountDesktop([
      [{ id: 'folder', title: 'Folder', type: 'folder', children: [] }],
    ]);
    const trigger = tile(wrapper, 'folder');
    trigger.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
    await nextTick();
    expect(wrapper.get('[data-folder-dropout]').element).toBe(document.activeElement);
    if (navigate) await press('Tab');

    expect(await press('Escape')).toBe(true);
    expect(wrapper.find('[data-folder-dropout]').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  },
);

it.each([
  { detail: 1, navigate: false },
  { detail: 0, navigate: false },
  { detail: 1, navigate: true },
])(
  'returns focus to Add when closing the link dialog (click detail $detail, keyboard navigation $navigate)',
  async ({ detail, navigate }) => {
    const { wrapper } = mountDesktop([
      [{ id: 'folder', title: 'Folder', type: 'folder', children: [] }],
    ]);
    tile(wrapper, 'folder').click();
    await nextTick();

    const add = wrapper.get<HTMLButtonElement>('[data-folder-add]').element;
    add.focus();
    add.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
    await nextTick();
    await nextTick();
    expect(wrapper.find('#item-url').exists()).toBe(true);
    if (navigate) await press('Tab');

    expect(await press('Escape')).toBe(true);
    expect(wrapper.find('#item-url').exists()).toBe(false);
    expect(wrapper.find('[data-folder-dropout]').exists()).toBe(true);
    expect(document.activeElement).toBe(add);
  },
);

it('opens one shared note window from two widgets and persists only the widget reference in the desktop layout', async () => {
  const { store, wrapper, pinia } = mountDesktop([[]]);
  const notes = useNotesStore(pinia);
  const note = (await notes.create())!;
  notes.updateContent(note.id, 'Draft');
  store.addWidget(
    'stickyNote',
    'medium',
    { widgetType: 'stickyNote', mode: 'single', noteId: note.id },
    0,
  );
  store.addWidget(
    'stickyNote',
    'small',
    { widgetType: 'stickyNote', mode: 'single', noteId: note.id },
    0,
  );
  const tiles = store.flatItems.filter((item) => item.widgetType === 'stickyNote');

  await nextTick();
  tile(wrapper, tiles[0]!.id).click();
  const frame = await waitFor(() => wrapper.get(`[data-window-id="note-detail:${note.id}"]`));
  const editor = await waitFor(() => frame.get('textarea'));
  await editor.setValue('From the window');
  expect(notes.find(note.id)?.content).toBe('From the window');
  expect(
    store.flatItems
      .filter((item) => item.widgetType === 'stickyNote')
      .map((item) => item.widgetConfig),
  ).toEqual(tiles.map((item) => item.widgetConfig));

  tile(wrapper, tiles[1]!.id).click();
  await flushPromises();
  expect(wrapper.findAll(`[data-window-id="note-detail:${note.id}"]`)).toHaveLength(1);
  await frame.get('[data-window-close]').trigger('click');
  await waitFor(() => expect(frame.element.isConnected).toBe(false));
  expect(notes.statuses[note.id]).toBeUndefined();
});

it('keeps the notes app simple and mirrors note opacity on desktop widgets', async () => {
  const { store, wrapper, pinia } = mountDesktop([[NOTES_APP]]);
  const notes = useNotesStore(pinia);
  const note = (await notes.create())!;
  notes.updateContent(note.id, '出行计划\n- 啊实打实的');
  await notes.setCanvas([{ ...notes.canvas.get(note.id)!, opacity: 0.45 }]);
  store.addItem(noteTile('note-widget', note.id), 0);
  await nextTick();

  const widget = await waitFor(() =>
    wrapper.get('[data-item-id="note-widget"] .note-single-widget'),
  );
  expect(widget.attributes('style')).toContain('--note-fill: 45%');
  expect(widget.attributes('style')).toContain('--note-glass-alpha: 36%');

  await wrapper.get(`[data-item-id="${NOTES_APP.id}"]`).trigger('click');
  const app = await waitFor(() => wrapper.get('[data-notes-app]'));
  expect(app.find('input').exists()).toBe(false);
  expect(app.find('.notes-title-actions').exists()).toBe(false);
  const frame = wrapper.get(`[data-window-id="${NOTES_APP.id.slice(4)}"]`);
  const actions = await waitFor(() => frame.findAll('.notes-title-action'));
  expect(actions).toHaveLength(2);
  expect(frame.get('[data-notes-toggle-all]').text()).toContain(defaultT('notes.collapseAll'));
  expect(frame.get('[data-notes-create]').text()).toContain(defaultT('notes.new'));
  const card = app.get(`[data-note-card="${note.id}"]`);
  await card.get(`[aria-label="${defaultT('notes.opacity')}"]`).trigger('click');
  expect(await waitFor(() => document.querySelector('[data-note-opacity-slider]'))).not.toBeNull();
  const collapse = card.get('.note-card-collapse');
  expect(collapse.element.nextElementSibling?.classList.contains('note-card-title')).toBe(true);
  await collapse.trigger('click');
  await waitFor(() => expect(notes.canvas.get(note.id)?.collapsed).toBe(true));
});

it('hides and reveals sticky note widget content from its corner button', async () => {
  const { store, wrapper, pinia } = mountDesktop([[NOTES_APP]]);
  const notes = useNotesStore(pinia);
  const note = (await notes.create())!;
  notes.updateContent(note.id, '私密便笺\n- 不要展示');
  store.addItem(noteTile('note-privacy', note.id), 0);
  await nextTick();

  const widget = await waitFor(() =>
    wrapper.get('[data-item-id="note-privacy"] .note-single-widget'),
  );
  const toggle = await waitFor(() => widget.get('[data-note-widget-visibility]'));
  expect(toggle.attributes('aria-label')).toBe(defaultT('notes.hideContent'));
  expect(toggle.attributes('aria-pressed')).toBe('false');
  expect(widget.text()).toContain('私密便笺');

  await toggle.trigger('click');
  await nextTick();
  expect(widget.text()).not.toContain('私密便笺');
  expect(widget.get('[data-note-widget-hidden]').text()).toContain(defaultT('notes.contentHidden'));
  expect(widget.get('[data-note-widget-visibility]').attributes('aria-label')).toBe(
    defaultT('notes.showContent'),
  );
  expect(widget.get('[data-note-widget-visibility]').attributes('aria-pressed')).toBe('true');
  expect(wrapper.findAll('[data-window-id^="note-detail:"]')).toHaveLength(0);

  await widget.get('[data-note-widget-hidden]').trigger('click');
  await nextTick();
  expect(wrapper.findAll('[data-window-id^="note-detail:"]')).toHaveLength(0);

  await widget.get('[data-note-widget-visibility]').trigger('click');
  await nextTick();
  expect(widget.text()).toContain('私密便笺');
  expect(widget.get('[data-note-widget-visibility]').attributes('aria-label')).toBe(
    defaultT('notes.hideContent'),
  );
});

it('switches sticky note widget color from the corner picker without opening detail', async () => {
  const { store, wrapper, pinia } = mountDesktop([[NOTES_APP]]);
  const notes = useNotesStore(pinia);
  const note = (await notes.create())!;
  notes.updateContent(note.id, '私密便笺\n- 不要展示');
  store.addItem(noteTile('note-color', note.id), 0);
  await nextTick();

  const widget = await waitFor(() =>
    wrapper.get('[data-item-id="note-color"] .note-single-widget'),
  );
  const picker = await waitFor(() => widget.get('[data-note-widget-color] button'));
  expect(widget.attributes('style')).toContain('#fef3c7');

  await picker.trigger('click');
  const dialog = await waitFor(() => {
    const element = document.querySelector('[role="dialog"]');
    expect(element).not.toBeNull();
    return element!;
  });
  const purple = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.getAttribute('aria-label') === defaultT('notes.colors.purple'),
  );
  expect(purple).toBeDefined();
  purple!.click();

  await waitFor(() => expect(notes.find(note.id)?.color).toBe('purple'));
  expect(widget.attributes('style')).toContain('#e9d5ff');
  expect(wrapper.findAll('[data-window-id^="note-detail:"]')).toHaveLength(0);
});

it('keeps note content clicks inside the notes window with Stage Manager enabled', async () => {
  const { wrapper, pinia } = mountDesktop([[NOTES_APP]]);
  await usePreferencesStore(pinia).setStageManager(true);
  const notes = useNotesStore(pinia);
  const note = (await notes.create())!;
  notes.updateContent(note.id, '出行计划\n- 啊实打实的\n- 是的阿萨德');

  await wrapper.get(`[data-item-id="${NOTES_APP.id}"]`).trigger('click');
  const app = await waitFor(() => wrapper.get('[data-notes-app]'));
  const frame = wrapper.get(`[data-window-id="${NOTES_APP.id.slice(4)}"]`);
  expect(frame.attributes('data-stage-view')).toBe('workspace');

  const content = app.get(`[data-note-card="${note.id}"] .note-paper-content`);
  await content.trigger('pointerdown', { button: 0, isPrimary: true, pointerId: 1 });
  await content.trigger('click');
  await nextTick();
  expect(wrapper.findAll('[data-window-id^="note-detail:"]')).toHaveLength(0);
  expect(frame.attributes('data-stage-view')).toBe('workspace');
});

it.each(['empty', 'toolbar', 'shortcut'])(
  'opens a new note in its own editor from the %s entry',
  async (entry) => {
    const { wrapper, pinia } = mountDesktop([[NOTES_APP]]);
    const notes = useNotesStore(pinia);
    const windows = useWindowsStore(pinia);
    await usePreferencesStore(pinia).setStageManager(true);
    await wrapper.get(`[data-item-id="${NOTES_APP.id}"]`).trigger('click');
    const app = await waitFor(() => wrapper.get('[data-notes-app]'));
    const main = wrapper.get<HTMLElement>('[data-window-id="notes"]');

    if (entry === 'shortcut') {
      main.element.focus();
      expect(await press('n', { metaKey: true })).toBe(true);
    } else {
      const button = await waitFor(() => {
        const target = main.get<HTMLButtonElement>(
          entry === 'empty' ? '.notes-empty button' : '[data-notes-create]',
        );
        expect(target.element.disabled).toBe(false);
        return target;
      });
      await button.trigger('click');
    }

    const detail = await waitFor(() =>
      wrapper.get<HTMLElement>('[data-window-id^="note-detail:"]'),
    );
    expect(notes.recent).toHaveLength(1);
    expect(detail.attributes('data-window-id')).toBe(`note-detail:${notes.recent[0]!.id}`);
    expect(main.attributes('data-stage-view')).toBe('thumbnail');
    expect(app.find('textarea').exists()).toBe(false);
    const editor = await waitFor(() => detail.get('textarea'));
    expect(document.activeElement).toBe(editor.element);
    await editor.setValue('新便笺\n正文');
    expect(await press('Escape')).toBe(true);

    const preview = detail.get('.note-paper-content');
    // A native browser click can replace the preview before it bubbles to the desktop.
    const text = document.createElement('span');
    preview.element.append(text);
    text.addEventListener('click', () => text.remove(), { once: true });
    const z = windows.visible.at(-1)?.z;
    await preview.trigger('pointerdown', { button: 0, isPrimary: true, pointerId: 1 });
    text.click();
    await nextTick();
    expect(document.activeElement).toBe(detail.get('textarea').element);
    expect(detail.attributes('data-stage-view')).toBe('workspace');
    expect(windows.visible.at(-1)?.z).toBe(z);
    expect(notes.find(notes.recent[0]!.id)?.content).toBe('新便笺\n正文');
  },
);

it('shares paper actions between the card and detail window without a pin command', async () => {
  const { wrapper, pinia } = mountDesktop([[NOTES_APP]]);
  const notes = useNotesStore(pinia);
  await wrapper.get(`[data-item-id="${NOTES_APP.id}"]`).trigger('click');
  const create = await waitFor(() => {
    const button = wrapper.get<HTMLButtonElement>('[data-notes-create]');
    expect(button.element.disabled).toBe(false);
    return button;
  });
  await create.trigger('click');
  const id = await waitFor(() => {
    expect(notes.recent).toHaveLength(1);
    return notes.recent[0]!.id;
  });
  const card = wrapper.get(`[data-note-card="${id}"]`);
  const detail = await waitFor(() => wrapper.get(`[data-window-id="note-detail:${id}"]`));
  const actions = await waitFor(() => detail.get('.note-paper-actions'));
  const labels = (buttons: ReturnType<typeof actions.findAll>) =>
    buttons.map((button) => button.attributes('aria-label'));
  expect(labels(actions.findAll('button'))).toEqual(
    labels(card.get('.note-paper-actions').findAll('button')),
  );
  await actions.get(`[aria-label="${defaultT('notes.opacity')}"]`).trigger('click');
  const slider = document.querySelector('[data-note-opacity-slider]');
  await waitFor(() => expect(document.activeElement).toBe(slider));
  expect(await press('ArrowLeft', { shiftKey: true })).toBe(true);
  await waitFor(() => expect(slider?.getAttribute('aria-valuenow')).toBe('90'));
  expect(card.attributes('style')).toContain('--note-fill: 90%');
  expect(detail.get('[data-window-header]').attributes('style')).toContain('--note-fill: 90%');
  expect(await press('Escape')).toBe(true);
  await actions.get(`[aria-label="${defaultT('notes.more')}"]`).trigger('click');
  const menu = await waitFor(() => wrapper.get('[role="menu"]'));
  expect(menu.text()).not.toContain('在便笺中查看');
  expect(menu.text()).not.toContain('编辑正文');
  expect(menu.text()).not.toContain('窗口置顶');
});

it('adds a countdown from the calendar detail through the desktop host', async () => {
  const { store, wrapper } = mountDesktop([
    [{ id: 'calendar', type: 'widget', title: 'Calendar', widgetType: 'calendar' }],
  ]);
  tile(wrapper, 'calendar').focus();
  tile(wrapper, 'calendar').click();
  const calendar = await waitFor(() => wrapper.get('[data-calendar-detail]'));
  const options = calendar.get('[role="group"]');
  await options.get('button:first-child').trigger('click');
  const year = calendar.get('[data-calendar-year]');
  expect(year.findAll('section')).toHaveLength(12);
  await year.findAll('section')[1]!.get('.year-day').trigger('click');
  expect(calendar.get('[data-calendar-month]').get('[aria-pressed="true"]').text()).toContain('1');
  await calendar
    .get('[data-calendar-month] .month-day[aria-pressed="true"]')
    .trigger('contextmenu');
  const add = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes('添加倒计时'),
  );
  expect(add).toBeDefined();
  add!.click();
  const targetDate = dateTimeInputIso('2026-02-01T23:59');
  expect(
    store.flatItems.find((item) => item.widgetType === 'countdown')?.widgetConfig,
  ).toMatchObject({
    widgetType: 'countdown',
    targetDate,
  });
  expect(store.canRollback).toBe(true);
  await calendar
    .get('[data-calendar-month] .month-day[aria-pressed="true"]')
    .trigger('contextmenu');
  const added = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes(defaultT('widget.calendar.countdownAdded')),
  );
  expect(added?.hasAttribute('disabled')).toBe(true);
});

it('adds the gallery selection and renders its lazy preview', async () => {
  const { store, wrapper } = mountDesktop([[link('Home')]]);
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const entry =
    document.querySelector<HTMLElement>('[data-menu-id="add-widget"]') ??
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
      item.textContent?.includes(defaultT('desktop.widgets')),
    );
  expect(entry).toBeDefined();
  entry!.click();
  const gallery = await waitFor(() => wrapper.get('[data-widget-gallery]'));
  await gallery.get('[data-widget-option="stickyNote"]').trigger('click');
  const preview = gallery.get('[data-preview-size="small"]');
  await waitFor(() => expect(preview.text()).toContain('周末计划'));
  await preview.get('.gallery-add').trigger('click');
  await waitFor(() =>
    expect(store.flatItems.find((item) => item.widgetType === 'stickyNote')).toMatchObject({
      widgetSize: 'small',
    }),
  );
});

it('adds the two calendar presets with the same size and distinct styles', async () => {
  const { wrapper, store } = mountDesktop([[link('Home'), WIDGETS_APP]]);
  await wrapper.get(`[data-item-id="${WIDGETS_APP_ID}"]`).trigger('click');
  const gallery = wrapper.get('[data-widget-gallery]');
  await gallery.get('[data-widget-option="calendar"]').trigger('click');
  expect(gallery.findAll('[data-preview-preset]')).toHaveLength(4);
  for (const variant of ['date', 'month']) {
    const entry = gallery.get(`[data-preview-preset="calendar-${variant}"]`);
    await entry.get('.gallery-add').trigger('click');
    expect(entry.find('.gallery-add-glyph--added').exists()).toBe(true);
    expect(gallery.findAll('.gallery-add-glyph--added')).toHaveLength(1);
  }
  const calendars = store.flatItems.filter((item) => item.widgetType === 'calendar');
  expect(calendars.map((item) => item.widgetSize)).toEqual(['medium', 'medium']);
  expect(calendars.map((item) => item.widgetConfig)).toEqual([
    { widgetType: 'calendar', variant: 'date' },
    { widgetType: 'calendar', variant: 'month' },
  ]);
});

it('keeps the widget gallery selection when switching away and back in Stage Manager', async () => {
  const { wrapper, pinia } = mountDesktop([[link('Home'), WIDGETS_APP, SETTINGS_APP]]);
  await usePreferencesStore(pinia).setStageManager(true);
  await wrapper.get(`[data-item-id="${WIDGETS_APP_ID}"]`).trigger('click');
  const gallery = wrapper.get('[data-window-id="widgets"]');
  await gallery.get('[data-widget-option="stickyNote"]').trigger('click');
  expect(gallery.attributes('data-stage-view')).toBe('workspace');

  await wrapper.get(`[data-item-id="${SETTINGS_APP_ID}"]`).trigger('click');
  expect(gallery.attributes('data-stage-view')).toBe('thumbnail');
  const thumbnail = wrapper.get(`[data-stage-group="window:${WIDGETS_APP_ID}"]`);
  expect(thumbnail.attributes('aria-label')).toContain(defaultT('desktop.widgets'));
  await thumbnail.trigger('click');
  expect(gallery.attributes('data-stage-view')).toBe('workspace');
  expect(gallery.get('[data-widget-option="stickyNote"]').attributes('aria-selected')).toBe('true');
});

it('drops a gallery widget at the last pointer cell and undoes the placement', async () => {
  const { store, wrapper, dispatch } = mountReflowDesktop([link('Home'), { ...WIDGETS_APP }]);
  await wrapper.get(`[data-item-id="${WIDGETS_APP_ID}"]`).trigger('click');
  const gallery = wrapper.get<HTMLElement>('[data-window-id="widgets"]');
  await gallery.get('[data-widget-option="stickyNote"]').trigger('click');
  const grab = gallery.get<HTMLElement>('[data-preview-size="small"] .gallery-add').element;
  vi.spyOn(grab, 'getBoundingClientRect').mockReturnValue(new DOMRect(58, 70, 80, 80));
  const previous = store.layout;

  dispatch('pointerdown', 0, grab);
  dispatch('pointermove', 2, window, 0, 260);
  await waitFor(() => expect(wrapper.find('[data-gallery-drop-slot]').exists()).toBe(true));
  const preview = wrapper.get<HTMLElement>('[data-gallery-drop-slot]').element;
  expect(preview.style.gridColumn).toBe('3 / span 2');
  expect(preview.style.gridRow).toBe('3 / span 1');
  expect(gallery.element.style.visibility).toBe('hidden');
  expect(gallery.attributes()).toHaveProperty('inert');
  expect(store.layout).toBe(previous);

  dispatch('pointerup', 4, window, 0, 360);
  await nextTick();
  expect(gallery.element.style.visibility).toBe('');
  expect(gallery.attributes('inert')).toBeUndefined();
  await waitFor(() =>
    expect(store.flatItems.find((item) => item.widgetType === 'stickyNote')?.position).toEqual({
      col: 4,
      row: 3,
    }),
  );
  expect(store.rollback()).toBe(true);
  expect(store.layout).toEqual(previous);
});

it.each([false, true])(
  'uses the same maximize and title-bar preferences for built-ins with Stage Manager %s',
  async (stageEnabled) => {
    const { wrapper, pinia } = mountDesktop([[link('Home'), ...SYSTEM_APPS]]);
    const preferences = usePreferencesStore(pinia);
    const windows = useWindowsStore(pinia);
    await preferences.setStageManager(stageEnabled);

    for (const app of SYSTEM_APPS) {
      const launcher = wrapper.get(`[data-item-id="${app.id}"]`);
      const id = app.id.slice(4);
      await launcher.trigger('click');
      const frame = wrapper.get(`[data-window-id="${id}"]`);
      const titlebar = frame.get('[data-window-header]');
      const maximize = frame.get<HTMLButtonElement>('[data-window-fullscreen]');
      if (app.id === NOTES_APP.id || app.id === WIDGETS_APP.id) {
        expect(windows.get(id)?.fullscreen).toBe(false);
        if (stageEnabled) expect(frame.attributes('data-stage-view')).toBe('workspace');
        expect(maximize.element.disabled).toBe(false);
        maximize.element.click();
        await nextTick();
        expect(windows.get(id)?.fullscreen).toBe(true);
        expect(windows.get(id)?.flush).toBe(true);
        if (stageEnabled) expect(frame.attributes('data-stage-view')).toBeUndefined();
        expect(maximize.attributes('aria-label')).toBe(defaultT('window.restore'));
        maximize.element.click();
        await nextTick();
        expect(windows.get(id)?.fullscreen).toBe(false);
        if (stageEnabled) expect(frame.attributes('data-stage-view')).toBe('workspace');
        expect(maximize.attributes('aria-label')).toBe(defaultT('window.fullscreen'));
        await frame.get('[data-window-close]').trigger('click');
        continue;
      }
      if (app.id === WALLPAPER_APP.id) {
        expect(maximize.element.disabled).toBe(false);
        maximize.element.click();
        expect(windows.get(id)?.fullscreen).toBe(true);
        await nextTick();
        expect(frame.attributes('style')).toContain('top: 0px');
        expect(frame.attributes('style')).toContain('height: 100vh');
        maximize.element.click();
        expect(windows.get(id)?.fullscreen).toBe(false);
        await nextTick();
        await frame.get('[data-window-close]').trigger('click');
        continue;
      }
      expect(maximize.element.disabled).toBe(true);
      const before = frame.attributes('style');

      await preferences.setDock('titleDoubleClick', 'fill');
      maximize.element.click();
      await titlebar.trigger('dblclick');
      expect(windows.get(id)?.fullscreen).toBe(false);
      expect(frame.attributes('style')).toBe(before);

      const rect = windows.get(id)!.rect;
      windows.setRect(id, { ...rect, width: 480, height: 330 });
      await nextTick();
      const smaller = frame.attributes('style');
      await preferences.setDock('titleDoubleClick', 'zoom');
      await titlebar.trigger('dblclick');
      expect(windows.get(id)?.fullscreen).toBe(false);
      expect(frame.attributes('style')).not.toBe(smaller);
      await titlebar.trigger('dblclick');
      expect(frame.attributes('style')).toBe(smaller);

      await preferences.setDock('titleDoubleClick', 'minimize');
      await titlebar.trigger('dblclick');
      expect(windows.get(id)?.minimized).toBe(true);
      await launcher.trigger('click');
      expect(windows.get(id)?.minimized).toBe(false);

      await preferences.setDock('titleDoubleClick', 'none');
      await titlebar.trigger('dblclick');
      expect(windows.get(id)?.minimized).toBe(false);
      await frame.get('[data-window-close]').trigger('click');
    }
  },
);

it('warns instead of displacing an existing pin when the Dock is full', async () => {
  const links = Array.from({ length: 63 }, (_, index) => link('pinned-' + index));
  const { store, wrapper } = mountDesktop([[EXPLORE_APP, ...links]]);
  for (const item of links) store.pinToDock(item.id);
  await store.flush();
  const full = store.dockPins;
  expect(full).toHaveLength(64);
  await wrapper.get(`[data-item-id="${EXPLORE_APP.id}"]`).trigger('contextmenu');
  await wrapper
    .findAll('[role="menuitem"]')
    .find((item) => item.text() === defaultT('desktop.pinApp'))!
    .trigger('click');
  expect(store.dockPins).toBe(full);
  const toast = toastItems.value.find((item) => item.message === defaultT('desktop.dockFull'));
  expect(toast?.kind).toBe('warning');
  if (toast) dismissToast(toast.id);
});

it('keeps built-in desktop shortcuts independent of Dock pins and uses one running window', async () => {
  const { store, wrapper, pinia } = mountDesktop([[link('Home'), ...SYSTEM_APPS]]);
  const windows = useWindowsStore(pinia);
  for (const id of [...store.dockPins]) if (id !== APPS_APP_ID) store.unpinFromDock(id);
  await nextTick();
  const menuItem = (name: string) =>
    wrapper.findAll('[role="menuitem"]').find((item) => item.text() === name);

  for (const app of SYSTEM_APPS) {
    const desktopSelector = `[data-item-id="${app.id}"]`;
    const dockSelector = `[data-dock-item="${app.id}"]`;
    const windowId = app.id.slice(4);
    const viewSelector = `[data-window-id="${windowId}"]`;
    const iconSelector = `img.meowv-os-app-art[src*="${app.icon}-256.webp"]`;

    expect(wrapper.get(desktopSelector).find(iconSelector).exists()).toBe(true);
    expect(wrapper.find(dockSelector).exists()).toBe(false);

    await wrapper.get(desktopSelector).trigger('contextmenu');
    await menuItem(defaultT('desktop.pinApp'))!.trigger('click');
    expect(wrapper.find(desktopSelector).exists()).toBe(true);
    expect(wrapper.get(dockSelector).find(iconSelector).exists()).toBe(true);

    await wrapper.get(dockSelector).trigger('click');
    expect(wrapper.find(viewSelector).exists()).toBe(true);
    await wrapper.get(desktopSelector).trigger('click');
    expect(wrapper.findAll(viewSelector)).toHaveLength(1);
    await wrapper.get(dockSelector).trigger('contextmenu');
    const dockMenu = wrapper.get('[data-dock-menu]');
    const unpin = dockMenu
      .findAll('[role="menuitem"]')
      .find((item) => item.text() === defaultT('window.removeDockPin'));
    expect(unpin, app.id).toBeDefined();
    await unpin!.trigger('click');
    expect(wrapper.get(dockSelector).attributes('data-dock-pinned'), app.id).toBeUndefined();
    expect(wrapper.find(desktopSelector).exists()).toBe(true);

    await wrapper.get(desktopSelector).trigger('contextmenu');
    await menuItem(defaultT('desktop.removeAppShortcut'))!.trigger('click');
    expect(wrapper.find(desktopSelector).exists()).toBe(false);
    expect(wrapper.find(viewSelector).exists()).toBe(true);
    windows.close(windowId);
    await nextTick();
    expect(wrapper.find(dockSelector).exists()).toBe(false);
  }
});

it('locks the desktop after holding Space and shows the hold progress', async () => {
  vi.useFakeTimers();
  try {
    const { wrapper, pinia } = mountDesktop([[link('Google')]]);
    const settings = usePreferencesStore(pinia);
    settings.restoreStorage(null, { lockIdleTimeout: 300, holdSpaceToLock: true });
    await nextTick();
    const root = wrapper.get<HTMLElement>('[data-desktop-root]');
    const press = (type: 'keydown' | 'keyup', repeat = false) => {
      const event = new KeyboardEvent(type, {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
        repeat,
      });
      root.element.dispatchEvent(event);
      return event;
    };
    const hint = () => wrapper.find('[data-space-lock-hint]');

    root.element.focus();
    expect(press('keydown').defaultPrevented).toBe(true);
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('holding');
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);

    vi.advanceTimersByTime(SPACE_LOCK_HOLD_MS - 1);
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('holding');
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);

    vi.advanceTimersByTime(1);
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('complete');
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);

    vi.advanceTimersByTime(SPACE_LOCK_CONFIRM_MS);
    await nextTick();
    expect(hint().exists()).toBe(false);
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(true);
    // 游客没有头像可取，锁屏底部只有上滑箭头。
    expect(wrapper.find('[data-lock-screen] img').exists()).toBe(false);

    const lockScreen = wrapper.get<HTMLElement>('[data-lock-screen]');
    lockScreen.element.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    vi.advanceTimersByTime(1000);
    await nextTick();
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('retracts the hold progress without locking when Space is released early', async () => {
  vi.useFakeTimers();
  try {
    const { wrapper, pinia } = mountDesktop([[link('Google')]]);
    usePreferencesStore(pinia).restoreStorage(null, {
      lockIdleTimeout: 300,
      holdSpaceToLock: true,
    });
    await nextTick();
    const root = wrapper.get<HTMLElement>('[data-desktop-root]');
    const press = (type: 'keydown' | 'keyup') =>
      root.element.dispatchEvent(
        new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
      );
    const hint = () => wrapper.find('[data-space-lock-hint]');

    root.element.focus();
    press('keydown');
    vi.advanceTimersByTime(SPACE_LOCK_HOLD_MS - 300);
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('holding');

    press('keyup');
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('settling');
    vi.advanceTimersByTime(SPACE_LOCK_SETTLE_MS);
    await nextTick();
    expect(hint().exists()).toBe(false);

    // 回退之后继续等满整个阈值时长也不会锁。
    vi.advanceTimersByTime(SPACE_LOCK_HOLD_MS);
    await nextTick();
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);

    // 重新按住从头计时，仍能正常触发。
    press('keydown');
    vi.advanceTimersByTime(SPACE_LOCK_HOLD_MS);
    await nextTick();
    expect(hint().attributes('data-phase')).toBe('complete');
    vi.advanceTimersByTime(SPACE_LOCK_CONFIRM_MS);
    await nextTick();
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('shows no hold progress while the preference is off', async () => {
  vi.useFakeTimers();
  try {
    const { wrapper } = mountDesktop([[link('Google')]]);
    await nextTick();
    const root = wrapper.get<HTMLElement>('[data-desktop-root]');
    root.element.focus();
    root.element.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      }),
    );
    await nextTick();
    expect(wrapper.find('[data-space-lock-hint]').exists()).toBe(false);
    vi.advanceTimersByTime(SPACE_LOCK_HOLD_MS + SPACE_LOCK_CONFIRM_MS);
    await nextTick();
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('requests the lock-screen avatar only for signed-in users with the switch on', async () => {
  const { pinia } = mountDesktop([[link('Google')]]);
  const settings = usePreferencesStore(pinia);
  settings.restoreStorage(null, { lockScreenAvatar: true });
  const readAvatar = vi
    .spyOn(meowvOSApi.user, 'readAvatar')
    .mockRejectedValue(new Error('no avatar'));
  const auth = useAuthStore(pinia);
  await nextTick();
  // 游客：开关即使为真，也不产生头像请求。
  expect(readAvatar).not.toHaveBeenCalled();

  auth.profile = { id: 'u1', email: 'a@example.test', avatarRevision: 1, hasCustomAvatar: true };
  await nextTick();
  await flushPromises();
  expect(readAvatar).toHaveBeenCalledOnce();

  // 关掉开关后不再取图。
  settings.lockScreenAvatar = false;
  await nextTick();
  await flushPromises();
  expect(readAvatar).toHaveBeenCalledOnce();
});

it('does not open an edit window when clicking a clock and keeps its wide tile framed', async () => {
  const clock: DesktopItem = {
    id: 'clock-mini',
    title: '时钟',
    type: 'widget',
    widgetType: 'clock',
    widgetSize: 'mini',
  };
  const { wrapper } = mountDesktop([
    [
      clock,
      { ...clock, id: 'clock-small', widgetSize: 'small' },
      { ...clock, id: 'clock-medium', widgetSize: 'medium' },
    ],
  ]);
  const small = wrapper.get('[data-item-id="clock-small"]');
  const mini = wrapper.get('[data-item-id="clock-mini"]');
  const medium = wrapper.get('[data-item-id="clock-medium"]');
  expect(mini.attributes('data-widget-material')).toBe('icon');
  expect(small.attributes('data-widget-material')).toBe('neutral');
  expect(medium.attributes('data-widget-material')).toBe('icon');
  await mini.trigger('click');
  await nextTick();
  expect(wrapper.find('[data-window-id="widget-config:clock-mini"]').exists()).toBe(false);
});

it('opens the calculator from the desktop and keeps Space inside the window', async () => {
  const item: DesktopItem = {
    id: 'calculator',
    title: '计算器',
    type: 'widget',
    widgetType: 'calculator',
    widgetSize: 'small',
  };
  const { wrapper, pinia } = mountDesktop([[item]]);
  const settings = usePreferencesStore(pinia);
  settings.restoreStorage(null, { lockIdleTimeout: 300, holdSpaceToLock: true });
  const calculator = wrapper.get('[data-item-id="calculator"]');
  expect(calculator.attributes('data-widget-material')).toBe('neutral');
  const launcher = '[data-widget-body="calculator"] button';
  await waitFor(() => expect(calculator.get(launcher).text()).toBe('计算器'));
  await calculator.get(launcher).trigger('click');
  // 窗口内容是异步组件，必须在面板出现后再取引用，否则拿到的是被替换掉的旧节点。
  await waitFor(
    () =>
      expect(wrapper.find('[data-window-id="calculator"] [data-calculator-panel]').exists()).toBe(
        true,
      ),
    { timeout: 5_000 },
  );
  const frame = wrapper.get('[data-window-id="calculator"]');
  expect(frame.get('[data-window-fullscreen]').attributes()).toHaveProperty('disabled');

  vi.useFakeTimers();
  try {
    await frame.get('[data-calculator-panel]').trigger('keydown', { code: 'Space', key: ' ' });
    vi.advanceTimersByTime(1000);
    await nextTick();
    expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('keeps the desktop covered while locked, swiping, and animating out', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const { wrapper } = mountDesktop([[link('Google')]]);
  const desktopContent = wrapper.get('[data-desktop-content]');
  const wallpaper = wrapper.get('[data-wallpaper-surface]');
  expect(wrapper.find('button[title="锁定"]').exists()).toBe(false);

  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const lock = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === defaultT('desktop.lock'),
  );
  expect(lock).toBeDefined();
  lock!.click();
  await nextTick();
  const lockScreen = wrapper.get<HTMLElement>('[data-lock-screen]');
  const content = lockScreen.get('.meowv-os-lock-content');
  expect(document.activeElement).toBe(lockScreen.element);
  expect(desktopContent.isVisible()).toBe(false);
  expect(wallpaper.classes()).toContain('z-[650]');

  lockScreen.element.setPointerCapture = vi.fn();
  await lockScreen.trigger('pointerdown', {
    isPrimary: true,
    pointerId: 1,
    button: 0,
    clientY: 120,
  });
  await lockScreen.trigger('pointermove', { pointerId: 1, clientY: 95 });
  expect(content.attributes('style')).toContain('--meowv-os-lock-offset: -25px');
  expect(lockScreen.attributes('style')).toBeUndefined();
  expect(desktopContent.isVisible()).toBe(false);
  await lockScreen.trigger('pointercancel', { pointerId: 1 });

  await lockScreen.trigger('keydown', { key: 'Escape' });
  expect(content.classes()).toContain('meowv-os-lock-leaving');
  expect(desktopContent.isVisible()).toBe(false);
  await content.trigger('animationend', { animationName: 'meowv-os-lock-out' });
  expect(wrapper.find('[data-lock-screen]').exists()).toBe(false);
  expect(desktopContent.isVisible()).toBe(true);
  expect(wallpaper.classes()).toContain('-z-10');
});

it('opens Settings from its app icon in the desktop context menu', async () => {
  const { wrapper } = mountDesktop([[link('Home')]]);
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const entry = wrapper
    .findAll('[role="menuitem"]')
    .find((item) => item.text() === defaultT('desktop.settings'));
  expect(entry?.get('img.meowv-os-app-art').attributes('src')).toContain('settings-256.webp');
  await entry!.trigger('click');
  expect(wrapper.find('[data-window-id="settings"]').exists()).toBe(true);
});

it('opens a match after explicit search focus and restores a single launcher in Stage Manager', async () => {
  const { wrapper, pinia } = mountDesktop([[link('Home')]]);
  await usePreferencesStore(pinia).setStageManager(true);
  const dock = wrapper.get(`[data-dock-item="${APPS_APP_ID}"]`);
  await dock.trigger('click');
  const search = await waitFor(() =>
    wrapper.get<HTMLInputElement>('[data-window-id="apps"] input[type="search"]'),
  );
  expect(document.activeElement).toBe(wrapper.get('[data-window-id="apps"]').element);
  expect(wrapper.find(`[data-app-id="${APPS_APP_ID}"]`).exists()).toBe(false);

  search.element.focus();
  await search.setValue('jsq');
  expect(wrapper.findAll('[data-app-id]').map((item) => item.attributes('data-app-id'))).toEqual([
    'app-calculator',
  ]);
  expect(await press('ArrowDown')).toBe(true);
  expect(await press('Enter')).toBe(true);
  const windows = useWindowsStore(pinia);
  expect(windows.get('apps')?.minimized).toBe(true);
  expect(wrapper.get('[data-window-id="calculator"]').attributes('data-stage-view')).toBe(
    'workspace',
  );

  await dock.trigger('click');
  expect(windows.get('apps')?.minimized).toBe(false);
  expect(wrapper.findAll('[data-window-id="apps"]')).toHaveLength(1);
  expect(document.activeElement).toBe(search.element);
  expect(search.element.value).toBe('');
});

it('delivers OS files to a mounted feature through the registry without persisting the payload', async () => {
  const entry = featureWindow('preview')!;
  const original = { ...entry };
  const sessions: PreviewSource[] = [];
  // 测试应用只在本例中替换已登记的浏览器窗口。
  const component = defineComponent({
    props: { files: { type: Object as PropType<WindowFiles>, required: true } },
    setup(props) {
      onUnmounted(
        props.files.receive((session) => {
          sessions.push(session);
        }),
      );
      return () => h('div', 'Test reader');
    },
  });
  Object.assign(entry, {
    files: 'preview',
    context: ({ files }: { files: WindowFiles }) => ({ props: { files } }),
    load: async () => component,
    component,
  });
  try {
    const { wrapper, store, pinia } = mountDesktop([[link('Home')]]);
    const windows = useWindowsStore(pinia);
    const root = wrapper.get('[data-desktop-root]');
    const drop = (...names: string[]) =>
      root.trigger('drop', {
        dataTransfer: { types: ['Files'], files: names.map((name) => new File(['draft'], name)) },
      });
    await drop('one.fixture', 'two.fixture');
    await waitFor(() => expect(sessions).toHaveLength(2));
    expect(sessions.map((s) => s.file.name)).toEqual(['one.fixture', 'two.fixture']);
    expect(windows.instances).toHaveLength(1);
    expect(JSON.stringify([windows.instances, store.layout])).not.toContain('one.fixture');
    await wrapper.get('[data-window-close]').trigger('click');
    expect(sessions[0].signal.aborted).toBe(true);
    await drop('three.fixture');
    await waitFor(() => expect(sessions).toHaveLength(3));
    expect(sessions[2].signal.aborted).toBe(false);
    await root.trigger('contextmenu');
    const lock = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === defaultT('desktop.lock'),
    );
    lock!.click();
    await nextTick();
    await drop('four.fixture');
    await flushPromises();
    expect(sessions).toHaveLength(3);
  } finally {
    delete entry.files;
    Object.assign(entry, original);
  }
});

it('shows File only on the desktop and dismisses its popup when an app opens', async () => {
  const { wrapper, pinia } = mountDesktop([[link('Home')]]);
  await wrapper.get('[data-file-menu]').trigger('click');
  expect(wrapper.find('[data-system-popover]').exists()).toBe(true);
  await wrapper.get('[data-dock-item="app-apps"]').trigger('click');
  await nextTick();
  expect(wrapper.find('[data-menu-active-app]').exists()).toBe(true);
  expect(wrapper.find('[data-file-menu]').exists()).toBe(false);
  expect(wrapper.find('[data-system-popover]').exists()).toBe(false);
  useWindowsStore(pinia).close('apps');
  await nextTick();
  expect(wrapper.find('[data-file-menu]').exists()).toBe(true);
});

it('opens the left File menu by keyboard, switches menus and returns focus on Escape', async () => {
  const { wrapper } = mountDesktop([[link('Home')]]);
  const button = wrapper.get('[data-file-menu]');
  await button.trigger('keydown', { key: 'ArrowDown' });
  const labels = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim());
  expect(labels()).toEqual(['打开文件…', '最近打开的文件']);
  expect(document.activeElement?.textContent?.trim()).toBe('打开文件…');
  await press('ArrowLeft');
  expect(labels()).toContain(defaultT('menuBar.about'));
  await press('ArrowRight');
  await press('Escape');
  expect(document.activeElement).toBe(button.element);
  await button.trigger('click');
  const recent = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === defaultT('files.recent'),
  );
  expect((recent as HTMLButtonElement).disabled).toBe(true);
  recent!.click();
  expect(wrapper.find('[data-meowv-os-modal]').exists()).toBe(false);
  expect(wrapper.find('[data-system-popover]').exists()).toBe(true);
  await press('Escape');
  expect(wrapper.find('[data-meowv-os-modal]').exists()).toBe(false);
});

it('shows the shortened blank desktop menu and uses the widgets app icon', async () => {
  const { wrapper } = mountDesktop([[link('Home'), WIDGETS_APP]]);
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  expect(items.map((item) => item.textContent?.trim())).toEqual([
    '添加链接',
    '新建文件夹',
    '小组件',
    '整理',
    '设置',
    '锁定',
  ]);
  expect(
    items
      .find((item) => item.textContent?.trim() === '小组件')
      ?.querySelector('img.meowv-os-app-art')
      ?.getAttribute('src'),
  ).toContain('widgets-256.webp');
  expect(wrapper.get(`[data-item-id="${WIDGETS_APP_ID}"]`).attributes('aria-label')).toBe('小组件');
});

it('does not open the desktop menu when right-clicking the Stage Manager rail', async () => {
  const { wrapper, pinia } = mountDesktop([[link('Home'), WIDGETS_APP, SETTINGS_APP]]);
  await usePreferencesStore(pinia).setStageManager(true);
  await wrapper.get(`[data-item-id="${WIDGETS_APP_ID}"]`).trigger('click');
  await wrapper.get(`[data-item-id="${SETTINGS_APP_ID}"]`).trigger('click');
  const reveal = wrapper.get('[data-stage-reveal]');
  const rail = wrapper.get('[data-stage-rail]');
  const group = wrapper.get('[data-stage-group]');

  for (const target of [reveal, rail, group]) {
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 40,
      clientY: 300,
    });
    target.element.dispatchEvent(event);
    await nextTick();
    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  }
});

it('reports whether tidying moved tiles and keeps the existing undo entry', async () => {
  const big: DesktopItem = {
    id: 'Big',
    title: 'Big',
    type: 'widget',
    widgetType: 'clock',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const { store, wrapper } = mountDesktop([
    [link('Other')],
    [big, { ...link('A'), position: { col: 3, row: 0 } }],
  ]);
  store.setCurrentPage(1);
  await nextTick();
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const tidy = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === '整理',
  );
  expect(tidy).toBeDefined();
  tidy!.click();
  await nextTick();

  expect(store.layout.pages[1]?.find((item) => item.id === 'A')?.position).toEqual({
    col: 2,
    row: 0,
  });
  expect(store.canRollback).toBe(true);
  const feedback = () => toastItems.value.find((item) => item.key === 'desktop-tidy-layout');
  expect(feedback()).toMatchObject({ message: defaultT('desktop.tidyChanged'), kind: 'success' });
  const organized = store.layout;
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    .find((item) => item.textContent?.trim() === '整理')!
    .click();
  expect(store.layout).toBe(organized);
  expect(feedback()).toMatchObject({ message: defaultT('desktop.tidyUnchanged'), kind: 'info' });
  await nextTick();
  await wrapper.get('[data-desktop-root]').trigger('contextmenu');
  const undo = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === defaultT('desktop.undo'),
  );
  expect(undo).toBeDefined();
  undo!.click();
  await nextTick();
  expect(store.layout.pages[1]?.find((item) => item.id === 'A')?.position).toEqual({
    col: 3,
    row: 0,
  });
  expect(store.canRollback).toBe(false);
});

it('opens the existing countdown editor directly from its desktop context menu', async () => {
  const { store, wrapper } = mountDesktop([
    [{ id: 'countdown', type: 'widget', title: '倒计时', widgetType: 'countdown' }],
  ]);
  const before = store.layout;
  await wrapper.get('[data-item-id="countdown"]').trigger('contextmenu');
  const action = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === defaultT('widget.countdown.edit'),
  );
  expect(action).toBeDefined();
  action!.click();
  const editor = await waitFor(() => wrapper.get('[data-window-id="widget-config:countdown"]'));
  await waitFor(() => expect(editor.text()).toContain(defaultT('widget.countdown.eventName')));
  expect(store.layout).toBe(before);
});

it('confirms logout from the global toast and cancels without signing out', async () => {
  const { pinia, wrapper } = mountDesktop([[]]);
  const auth = useAuthStore(pinia);
  auth.profile = { id: 'u1', email: 'a@example.test', avatarRevision: 0, hasCustomAvatar: false };
  const signOut = vi.spyOn(auth, 'signOut').mockResolvedValue(true);
  await nextTick();
  const systemMenu = wrapper.get<HTMLButtonElement>(`[aria-label="${defaultT('menuBar.system')}"]`);
  const openConfirmation = async () => {
    systemMenu.element.focus();
    await press('ArrowDown');
    const option = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === defaultT('menuBar.logout'),
    );
    expect(option).toBeDefined();
    option!.click();
    await nextTick();
    const toast = toastItems.value.find((item) => item.key === 'confirm:sign-out');
    expect(toast).toBeDefined();
    expect(toast!.message).toContain(defaultT('settings.profile.signOutConfirm'));
    expect(toast!.action?.label).toBe(defaultT('profile.signOut'));
    return toast!;
  };
  const toast = await openConfirmation();
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  expect(wrapper.get('[data-window-host]').attributes('inert')).toBeUndefined();
  dismissToast(toast.id);
  await flushPromises();
  expect(signOut).not.toHaveBeenCalled();
  expect(auth.userId).toBe('u1');

  const confirmed = await openConfirmation();
  dismissToast(confirmed.id, 'action');
  confirmed.action!.run();
  await flushPromises();
  expect(signOut).toHaveBeenCalledTimes(1);
});

it('uses the same logout confirmation toast in Settings', async () => {
  const { pinia, wrapper } = mountDesktop([[SETTINGS_APP]]);
  const auth = useAuthStore(pinia);
  auth.profile = { id: 'u1', email: 'a@example.test', avatarRevision: 0, hasCustomAvatar: false };
  const signOut = vi.spyOn(auth, 'signOut').mockResolvedValue(true);
  tile(wrapper, SETTINGS_APP.id).click();
  const label = defaultT('profile.signOut');
  const trigger = await waitFor(() => {
    const button = wrapper
      .findAll<HTMLButtonElement>('[data-window-id="settings"] button')
      .find((item) => item.text().trim() === label);
    expect(button).toBeDefined();
    return button!;
  });
  await trigger.trigger('click');
  await nextTick();
  const toast = toastItems.value.find((item) => item.key === 'confirm:sign-out');
  expect(toast?.message).toContain(defaultT('settings.profile.signOutConfirm'));
  expect(toast?.action?.label).toBe(label);
  dismissToast(toast!.id);
  await flushPromises();
  expect(signOut).not.toHaveBeenCalled();
});

it('switches to the next page on a horizontal swipe', async () => {
  const { store, wrapper } = mountDesktop([[link('First')], [link('Second')]]);
  const area = wrapper.get<HTMLElement>('.desktop-pages-area').element;
  area.setPointerCapture = vi.fn();
  const dispatch = (name: string, x: number) =>
    area.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        isPrimary: true,
        pointerId: 1,
        button: 0,
        clientX: x,
        clientY: 100,
      }),
    );
  dispatch('pointerdown', 900);
  dispatch('pointermove', 300);
  dispatch('pointerup', 300);
  await nextTick();
  expect(store.currentPage).toBe(1);
  expect(area.setPointerCapture).toHaveBeenCalledWith(1);
});

it('accepts a short flick in either direction even when the final movement arrives on release', async () => {
  const { store, wrapper } = mountDesktop([[link('First')], [link('Second')]]);
  const area = wrapper.get<HTMLElement>('.desktop-pages-area').element;
  area.setPointerCapture = vi.fn();
  const dispatch = (name: string, x: number, y: number, time: number) => {
    const event = new PointerEvent(name, {
      bubbles: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: x,
      clientY: y,
    });
    Object.defineProperty(event, 'timeStamp', { value: time });
    area.dispatchEvent(event);
  };

  dispatch('pointerdown', 500, 100, 0);
  dispatch('pointermove', 491, 100, 25);
  dispatch('pointerup', 478, 100, 80);
  await nextTick();
  expect(store.currentPage).toBe(1);

  dispatch('pointerdown', 500, 100, 100);
  dispatch('pointerup', 523, 101, 170);
  await nextTick();
  expect(store.currentPage).toBe(0);

  dispatch('pointerdown', 500, 100, 200);
  dispatch('pointerup', 491, 100, 210);
  dispatch('pointerdown', 500, 100, 250);
  dispatch('pointermove', 498, 135, 270);
  dispatch('pointerup', 475, 145, 290);
  expect(store.currentPage).toBe(0);

  dispatch('pointerdown', 500, 100, 300);
  dispatch('pointermove', 486, 100, 500);
  dispatch('pointerup', 476, 100, 750);
  expect(store.currentPage).toBe(1);
});

it('uses left and right to change desktop pages and keeps arrow keys inside an open folder', async () => {
  const folder: DesktopItem = {
    id: 'folder',
    type: 'folder',
    title: 'Folder',
    children: [link('Child')],
  };
  const { store, wrapper } = mountDesktop([[link('First')], [folder]]);
  tile(wrapper, 'First').focus();

  expect(await press('ArrowLeft')).toBe(false);
  expect(await press('ArrowRight')).toBe(true);
  expect(store.currentPage).toBe(1);
  expect(document.activeElement).toBe(wrapper.get('[data-desktop-root]').element);
  expect(await press('ArrowRight')).toBe(true);
  expect(store.currentPage).toBe(2);
  expect(await press('ArrowRight')).toBe(false);
  expect(await press('ArrowLeft')).toBe(true);

  tile(wrapper, 'folder').focus();
  tile(wrapper, 'folder').click();
  await nextTick();
  await press('ArrowLeft');
  expect(store.currentPage).toBe(1);

  await press('Escape');
  expect(await press('ArrowLeft')).toBe(true);
  expect(store.currentPage).toBe(0);
});

it('keeps two note windows independent and restores one minimized window from the Dock', async () => {
  const { store, wrapper, pinia } = mountDesktop([[]]);
  const notes = useNotesStore(pinia);
  const first = (await notes.create())!;
  const second = (await notes.create())!;
  const windowId = (id: string) => `note-detail:${id}`;
  const open = async (id: string) => {
    store.addItem(noteTile(id, id), 0);
    const button = await waitFor(() => wrapper.get(`[data-item-id="${id}"] .note-widget-content`));
    await button.trigger('click');
    return waitFor(() => wrapper.get(`[data-window-id="${windowId(id)}"]`), { timeout: 3000 });
  };
  const a = await open(first.id);
  const editor = await waitFor(() => a.get('textarea'));
  await editor.setValue('独立草稿');
  const b = await open(second.id);
  expect(notes.find(second.id)?.content).toBe('');
  expect(wrapper.find('[data-window-backdrop]').exists()).toBe(false);

  const dockA = wrapper.get(`[data-dock-item="${windowId(first.id)}"]`);
  await dockA.trigger('click');
  await a.get('[data-window-minimize]').trigger('click');
  expect(a.isVisible()).toBe(false);
  expect(b.isVisible()).toBe(true);
  await dockA.trigger('click');
  expect(a.isVisible()).toBe(true);
  expect(a.get('textarea').element).toBe(editor.element);
  expect(a.get<HTMLTextAreaElement>('textarea').element.value).toBe('独立草稿');
});

it('restores an unsaved settings draft and removes its Dock entry if the desktop widget is deleted', async () => {
  const { store, wrapper } = mountDesktop([
    [{ id: 'countdown', type: 'widget', title: 'Countdown', widgetType: 'countdown' }],
  ]);
  tile(wrapper, 'countdown').focus();
  tile(wrapper, 'countdown').click();
  await nextTick();
  const window = wrapper.get('[data-window-id="widget-config:countdown"]');
  const input = await waitFor(() => window.get<HTMLInputElement>('input[name="eventName"]'));
  await input.setValue('A draft');
  await window.get('[data-window-mobile-minimize]').trigger('click');
  expect(window.isVisible()).toBe(false);
  expect(store.flatItems[0]?.widgetConfig).toBeUndefined();

  tile(wrapper, 'countdown').click();
  await nextTick();
  expect(window.isVisible()).toBe(true);
  expect(window.get('input[name="eventName"]').element).toBe(input.element);
  expect(input.element.value).toBe('A draft');

  await window.get('[data-window-minimize]').trigger('click');
  store.removeItem('countdown');
  await nextTick();
  expect(wrapper.find('[data-window-id="widget-config:countdown"]').exists()).toBe(false);
  expect(wrapper.find('[data-window-dock]').exists()).toBe(true);
  expect(
    wrapper.findAll('[data-dock-item]').map((item) => item.attributes('data-dock-item')),
  ).toEqual([
    APPS_APP_ID,
    'app-widgets',
    'app-music',
    'app-notes',
    'app-wallpaper',
    'app-settings',
  ]);
});

it('opens countdown settings by keyboard and dismisses its date picker before discarding the draft', async () => {
  const { wrapper, store } = mountDesktop([
    [
      {
        id: 'countdown-keys',
        title: 'Countdown',
        type: 'widget',
        widgetType: 'countdown',
        widgetSize: 'mini',
      },
    ],
  ]);
  tile(wrapper, 'countdown-keys').focus();
  await press('Enter');
  const window = wrapper.get('[data-window-id="widget-config:countdown-keys"]');
  const date = await waitFor(() => window.get<HTMLInputElement>('input[name="targetDate"]'));
  date.element.focus();
  await press('ArrowDown');
  expect(wrapper.find('.picker-popover').exists()).toBe(true);
  expect(await press('Escape')).toBe(true);
  expect(date.element).toBe(document.activeElement);
  expect(window.element.isConnected).toBe(true);
  await window.get('input[name="eventName"]').setValue('临时名称');
  await press('Escape');
  expect(wrapper.find('[data-window-id="widget-config:countdown-keys"]').exists()).toBe(false);
  expect(store.flatItems[0]?.widgetConfig).toBeUndefined();
});

it('opens the same sign-in or registration dialog from the guest menu and settings', async () => {
  const { wrapper } = mountDesktop([[SETTINGS_APP]]);
  const label = '登录 / 注册';
  async function checkDialog() {
    const modal = await waitFor(() => wrapper.get('[data-window-id="auth"]'));
    expect(modal.attributes('aria-label')).toBe(label);
    await waitFor(() => modal.get('input[type="email"]'));
    expect(modal.find('.auth-form button').exists()).toBe(false);
    const submit = await waitFor(() => modal.get('[data-auth-submit]'));
    expect(submit.attributes('aria-label')).toBe('发送验证码');
  }

  await wrapper.get('[data-system-menu-bar] [aria-label="MeowvOS 系统菜单"]').trigger('click');
  const login = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === label,
  );
  expect(login).toBeDefined();
  login!.click();
  await checkDialog();
  await wrapper.get('[data-window-backdrop]').trigger('click');
  expect(wrapper.find('[data-window-id="auth"]').exists()).toBe(false);

  tile(wrapper, SETTINGS_APP.id).click();
  const button = await waitFor(() => wrapper.get('#setting-profile-avatar button'));
  expect(button.text()).toBe(label);
  await button.trigger('click');
  await checkDialog();
});

it('blocks the desktop and Dock while a login modal is open', async () => {
  const { wrapper, pinia } = mountDesktop([
    [{ id: 'calendar', type: 'widget', title: 'Calendar', widgetType: 'calendar' }],
  ]);
  tile(wrapper, 'calendar').click();
  await nextTick();
  const calendar = wrapper.get('[data-window-id="calendar"]');
  const dock = wrapper.get('[data-window-dock]');
  expect(calendar.attributes('aria-modal')).toBeUndefined();
  expect(dock.attributes('inert')).toBeUndefined();

  const desktopRoot = wrapper.get('[data-desktop-root]');
  await desktopRoot.trigger('contextmenu');
  expect(wrapper.find('[role="menu"]').exists()).toBe(true);

  // 头像入口已移除，登录窗口由窗口宿主直接打开。
  const authDefinition = featureWindow('auth');
  expect(authDefinition).toBeDefined();
  useWindowsStore(pinia).open(
    'auth',
    defaultT('auth.loginTab'),
    authDefinition!.placement,
    undefined,
    { modal: true },
  );
  await nextTick();
  expect(wrapper.get('[data-window-id="auth"]').attributes('aria-modal')).toBe('true');
  expect(wrapper.find('[data-window-backdrop]').exists()).toBe(true);
  expect(calendar.attributes()).toHaveProperty('inert');
  expect(dock.attributes()).toHaveProperty('inert');
  expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  await desktopRoot.trigger('contextmenu');
  expect(wrapper.find('[role="menu"]').exists()).toBe(false);

  await wrapper.get('[data-window-backdrop]').trigger('click');
  expect(wrapper.find('[data-window-id="auth"]').exists()).toBe(false);
  expect(calendar.attributes('inert')).toBeUndefined();
  expect(dock.attributes('inert')).toBeUndefined();
  expect(wrapper.find('[role="menu"]').exists()).toBe(false);
});

it('opens an item menu with Shift+F10, traverses pages, and returns focus on Escape', async () => {
  const { wrapper } = mountDesktop([[link('Keyboard menu')], [link('Second page')]]);
  const trigger = tile(wrapper, 'Keyboard menu');
  trigger.focus();
  expect(await press('F10', { shiftKey: true })).toBe(true);
  await waitFor(() =>
    expect(document.activeElement?.textContent?.trim()).toBe(defaultT('desktop.rename')),
  );
  await press('ArrowDown');
  await press('ArrowDown');
  expect(document.activeElement?.getAttribute('aria-haspopup')).toBe('menu');
  await press('ArrowRight');
  await nextTick();
  expect(document.activeElement?.textContent?.trim()).toBe(
    defaultT('desktop.moveToPageNumber', { page: 2 }),
  );
  await press('Escape');
  expect(document.activeElement?.getAttribute('aria-haspopup')).toBe('menu');
  await press('Escape');
  expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

it('keeps the launcher pinned and shows no redundant Dock actions', async () => {
  const { wrapper } = mountDesktop([[link('Home')]]);
  const dock = wrapper.get(`[data-dock-item="${APPS_APP_ID}"]`);
  await dock.trigger('contextmenu');
  expect(wrapper.find('[data-dock-menu]').exists()).toBe(false);
  expect(wrapper.find(`[data-item-id="${APPS_APP_ID}"]`).exists()).toBe(false);
  expect(dock.attributes('aria-haspopup')).toBeUndefined();
  expect(dock.attributes()).toHaveProperty('data-dock-pinned');
  await dock.trigger('click');
  const frame = wrapper.get('[data-window-id="apps"]');
  await dock.trigger('contextmenu');
  expect(
    wrapper
      .get('[data-dock-menu]')
      .findAll('[role="menuitem"]')
      .map((item) => item.text()),
  ).toEqual([defaultT('window.hide'), defaultT('window.quit')]);
  await frame.get('[data-window-close]').trigger('click');
  expect(wrapper.find('[data-window-id="apps"]').exists()).toBe(false);
  expect(dock.attributes()).toHaveProperty('data-dock-pinned');
});

it('shows the Dock menu for the current window state and keeps the tray after the last running entry closes', async () => {
  const { wrapper } = mountDesktop([
    [{ id: 'menu-countdown', type: 'widget', title: 'Countdown', widgetType: 'countdown' }],
  ]);
  tile(wrapper, 'menu-countdown').focus();
  await wrapper.get('[data-item-id="menu-countdown"]').trigger('click');
  const dockItem = wrapper.get<HTMLElement>('[data-dock-item="menu-countdown"]');
  dockItem.element.focus();
  await press('F10', { shiftKey: true });
  const menu = wrapper.get('[data-dock-menu]');
  expect(menu.findAll('[role="menuitem"]').map((item) => item.text())).toEqual([
    defaultT('window.hide'),
    defaultT('window.quit'),
  ]);
  await waitFor(() => expect(menu.element.contains(document.activeElement)).toBe(true));
  await press('Escape');
  expect(wrapper.find('[data-dock-menu]').exists()).toBe(false);
  expect(document.activeElement).toBe(dockItem.element);

  await dockItem.trigger('contextmenu');
  await wrapper.get('[data-dock-menu]').findAll('[role="menuitem"]')[0]!.trigger('click');
  expect(dockItem.attributes()).toHaveProperty('data-dock-minimized');
  await dockItem.trigger('contextmenu');
  expect(
    wrapper
      .get('[data-dock-menu]')
      .findAll('[role="menuitem"]')
      .map((item) => item.text()),
  ).toEqual([defaultT('window.quit')]);
  await dockItem.trigger('click');
  expect(dockItem.attributes('data-dock-minimized')).toBeUndefined();
  await dockItem.trigger('contextmenu');
  await wrapper.get('[data-dock-menu]').findAll('[role="menuitem"]')[1]!.trigger('click');
  expect(wrapper.find('[data-window-dock]').exists()).toBe(true);
  expect(
    wrapper.findAll('[data-dock-item]').map((item) => item.attributes('data-dock-item')),
  ).toEqual([
    APPS_APP_ID,
    'app-widgets',
    'app-music',
    'app-notes',
    'app-wallpaper',
    'app-settings',
  ]);
  expect(wrapper.find('.desktop-page-controls').exists()).toBe(true);
});

it('keeps a pinned link only in the Dock and brings it back on unpin', async () => {
  const { store, wrapper } = mountDesktop([[link('Pinned link')]]);
  store.pinToDock('Pinned link');
  await nextTick();
  expect(wrapper.find('[data-item-id="Pinned link"]').exists()).toBe(false);
  expect(wrapper.find('[data-dock-item="Pinned link"]').exists()).toBe(true);

  store.unpinFromDock('Pinned link');
  await nextTick();
  expect(tile(wrapper, 'Pinned link')).toBeDefined();
  expect(wrapper.find('[data-dock-item="Pinned link"]').exists()).toBe(false);
});

it('shows a pinned folder’s compact cover and opens the folder from the Dock', async () => {
  const folder: DesktopItem = {
    id: 'pinned-folder',
    type: 'folder',
    title: 'Pinned folder',
    children: ['first', 'second', 'third', 'fourth', 'fifth'].map((id) => ({
      ...link(id),
      icon: '🎵',
    })),
  };
  const { store, wrapper } = mountDesktop([[folder]]);
  store.pinToDock(folder.id);
  await nextTick();
  const pin = wrapper.get('[data-dock-item="pinned-folder"]');
  const cover = pin.get('[data-dock-folder-cover]');
  expect(cover.attributes('style')).toContain('--cover-side: 2');
  expect(cover.findAll('.folder-preview-cell')).toHaveLength(4);
  expect(cover.find('a').exists()).toBe(false);
  await pin.trigger('click');
  await waitFor(() => expect(wrapper.find('[data-folder-panel]').exists()).toBe(true));
});

it('minimizes open note windows from the desktop and restores the requested one from its Dock entry', async () => {
  const { store, wrapper, pinia } = mountDesktop([[]]);
  const notes = useNotesStore(pinia);
  const windows = useWindowsStore(pinia);
  const first = (await notes.create())!;
  const second = (await notes.create())!;
  const windowId = (id: string) => `note-detail:${id}`;
  for (const note of [first, second]) {
    store.addItem(noteTile(note.id, note.id), 0);
    const button = await waitFor(() =>
      wrapper.get(`[data-item-id="${note.id}"] .note-widget-content`),
    );
    await button.trigger('click');
    await waitFor(() => expect(windows.isOpen(windowId(note.id))).toBe(true), { timeout: 3000 });
  }
  await wrapper.get('.desktop-pages-area').trigger('click');
  expect(windows.get(windowId(first.id))?.minimized).toBe(true);
  expect(windows.get(windowId(second.id))?.minimized).toBe(true);
  await wrapper.get(`[data-dock-item="${windowId(first.id)}"]`).trigger('click');
  expect(windows.get(windowId(first.id))?.minimized).toBe(false);
  expect(windows.get(windowId(second.id))?.minimized).toBe(true);
});

it('isolates system editors, ignores wallpaper clicks and restores the same desktop on exit', async () => {
  const { wrapper } = mountDesktop([[link('Home')]]);
  const root = wrapper.get('[data-desktop-root]');
  const original = tile(wrapper, 'Home');
  async function click(selector: string) {
    const button = document.querySelector<HTMLElement>(selector);
    expect(button, selector).toBeTruthy();
    button!.click();
    await nextTick();
  }
  await click('.system-menu-clock');
  await click('[data-widget-center-edit]');
  expect(root.attributes('data-system-editing')).toBe('widget-center');
  await click('.widget-center-backdrop');
  expect(root.attributes('data-system-editing')).toBe('widget-center');
  await click('[data-system-menu-bar] [aria-label="控制中心"]');
  expect(root.attributes('data-system-editing')).toBeUndefined();
  await click('.control-edit-button');
  await click('.control-center-backdrop');
  expect(root.attributes('data-system-editing')).toBe('control-center');
  expect(wrapper.get('[data-window-host]').attributes()).toHaveProperty('inert');
  expect(document.querySelectorAll('.control-gallery-footer button')).toHaveLength(1);
  expect(document.querySelectorAll('.control-vacant')).toHaveLength(0);
  await click('[data-control-item="control-network"] .control-edit-hit');
  const menu = document.querySelector('.control-context-menu')!;
  expect(menu.classList.contains('context-menu-compact')).toBe(false);
  expect(menu.querySelectorAll('[role="menuitemradio"]')).toHaveLength(2);
  expect(menu.querySelector('[aria-checked="true"]')?.textContent?.trim()).toBe('2×1');
  await press('Escape');
  expect(root.attributes('data-system-editing')).toBe('control-center');
  await press('Escape');
  expect(root.attributes('data-system-editing')).toBeUndefined();
  expect(document.querySelector('[data-control-center]')).toBeTruthy();
  await press('Escape');
  expect(wrapper.get('[data-window-host]').attributes('inert')).toBeUndefined();
  expect(tile(wrapper, 'Home')).toBe(original);
});

// ---------------------------------------------------------------------------
// 桌面滚动方向
// ---------------------------------------------------------------------------

function measurePagedViewport(wrapper: VueWrapper, width: number, height: number): void {
  const viewport = wrapper.get<HTMLElement>('.desktop-page-viewport').element;
  Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
}

it('pages with vertical arrow keys when the desktop scroll direction is vertical', async () => {
  const { store, wrapper, pinia } = mountDesktop([[link('First')], [link('Second')]]);
  const settings = usePreferencesStore(pinia);
  await settings.setDesktopScrollDirection('vertical');
  await nextTick();
  expect(wrapper.get('[data-desktop-root]').attributes('data-scroll-direction')).toBe('vertical');

  await press('ArrowDown');
  expect(store.currentPage).toBe(1);
  await press('ArrowUp');
  expect(store.currentPage).toBe(0);

  // 横向键不再翻页，桌面仍停在第一页。
  await press('ArrowRight');
  expect(store.currentPage).toBe(0);
});

it('keeps the current page and aligns the track on the new axis', async () => {
  const { store, wrapper, pinia } = mountDesktop([
    [link('First')],
    [link('Second')],
    [link('Third')],
  ]);
  store.setCurrentPage(1);
  await nextTick();
  measurePagedViewport(wrapper, 1000, 600);
  await nextTick();

  const track = wrapper.get<HTMLElement>('.desktop-pages-track').element;
  const count = store.visiblePages.length;
  expect(track.style.width).toBe(`${1000 * count}px`);
  expect(track.style.height).toBe('600px');
  expect(track.style.transform).toBe('translate3d(-1000px, 0px, 0px)');

  const settings = usePreferencesStore(pinia);
  await settings.setDesktopScrollDirection('vertical');
  await nextTick();

  expect(store.currentPage).toBe(1);
  expect(track.style.width).toBe('1000px');
  expect(track.style.height).toBe(`${600 * count}px`);
  expect(track.style.transform).toBe('translate3d(0px, -600px, 0px)');
  // 切换方向不播放轨道过渡，下一次真实翻页才恢复动画。
  expect(track.style.transition).toBe('none');
});

it('pages the overflow page with the right rail instead of native scrolling', async () => {
  const { store, wrapper, pinia } = mountDesktop([[link('First')], [link('Second')]]);
  const settings = usePreferencesStore(pinia);
  await settings.setDesktopScrollDirection('vertical');
  await nextTick();

  const rail = wrapper.get('.desktop-page-touch-rail');
  const element = rail.element as HTMLElement;
  element.setPointerCapture = vi.fn();
  const navigate = vi.spyOn(store, 'setCurrentPage');
  await rail.trigger('pointerdown', {
    pointerId: 3,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    clientX: 980,
    clientY: 400,
  });
  expect(element.isConnected).toBe(true);
  await rail.trigger('pointerup', {
    pointerId: 3,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    clientX: 980,
    clientY: 340,
  });
  await nextTick();
  expect(navigate).toHaveBeenCalledWith(1);
  expect(store.currentPage).toBe(1);

  await rail.trigger('pointerdown', {
    pointerId: 4,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    clientX: 980,
    clientY: 300,
  });
  await rail.trigger('pointerup', {
    pointerId: 4,
    pointerType: 'touch',
    isPrimary: true,
    button: 0,
    clientX: 980,
    clientY: 360,
  });
  await nextTick();
  expect(store.currentPage).toBe(0);
});

it('pages on a vertical pointer drag when the current page does not scroll', async () => {
  const { store, wrapper, pinia } = mountDesktop([[link('First')], [link('Second')]]);
  const settings = usePreferencesStore(pinia);
  await settings.setDesktopScrollDirection('vertical');
  await nextTick();

  const area = wrapper.get<HTMLElement>('.desktop-pages-area').element;
  area.setPointerCapture = vi.fn();
  const dispatch = (name: string, y: number) =>
    area.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        isPrimary: true,
        pointerId: 5,
        pointerType: 'mouse',
        button: 0,
        clientX: 500,
        clientY: y,
      }),
    );

  dispatch('pointerdown', 500);
  dispatch('pointermove', 380);
  dispatch('pointerup', 380);
  await nextTick();
  expect(store.currentPage).toBe(1);

  dispatch('pointerdown', 300);
  dispatch('pointermove', 420);
  dispatch('pointerup', 420);
  await nextTick();
  expect(store.currentPage).toBe(0);
});

it('leaves a vertically overflowing page to native scrolling', async () => {
  const { store, wrapper, pinia } = mountDesktop([[link('First')], [link('Second')]]);
  const settings = usePreferencesStore(pinia);
  await settings.setDesktopScrollDirection('vertical');
  await nextTick();

  const section = wrapper.get<HTMLElement>('[data-page-drop="0"]').element;
  Object.defineProperty(section, 'scrollHeight', { configurable: true, value: 1200 });
  Object.defineProperty(section, 'clientHeight', { configurable: true, value: 600 });
  window.dispatchEvent(new Event('resize'));
  await nextTick();
  expect(section.dataset.pageOverflow).toBe('true');

  const area = wrapper.get<HTMLElement>('.desktop-pages-area').element;
  area.setPointerCapture = vi.fn();
  const dispatch = (name: string, y: number) =>
    area.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        isPrimary: true,
        pointerId: 6,
        pointerType: 'touch',
        button: 0,
        clientX: 500,
        clientY: y,
      }),
    );
  dispatch('pointerdown', 500);
  dispatch('pointermove', 300);
  dispatch('pointerup', 300);
  await nextTick();
  expect(store.currentPage).toBe(0);
});

it('leaves the layout untouched when the paging axis changes', async () => {
  const { store, pinia } = mountDesktop([[link('First')], [link('Second')]]);
  const before = JSON.stringify(store.layout);
  const dockPins = JSON.stringify(store.dockPins);
  const appOrder = JSON.stringify(store.appOrder);
  const settings = usePreferencesStore(pinia);

  await settings.setDesktopScrollDirection('vertical');
  await nextTick();

  expect(JSON.stringify(store.layout)).toBe(before);
  expect(JSON.stringify(store.dockPins)).toBe(dockPins);
  expect(JSON.stringify(store.appOrder)).toBe(appOrder);
  expect(store.canRollback).toBe(false);
  expect(store.pendingSync).toBe(false);
});

// ---------------------------------------------------------------------------
// 跨页拖拽
// ---------------------------------------------------------------------------

function mountCrossPageDesktop() {
  vi.stubGlobal('innerWidth', 800);
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('desktop-page-viewport')) return new DOMRect(0, 0, 800, 600);
    if (this.hasAttribute('data-drag-grid')) return new DOMRect(48, 60, 704, 300);
    const style = tileSlot(this);
    const col = parseInt(style.gridColumn);
    const row = parseInt(style.gridRow);
    if (!col || !row) return new DOMRect(0, 0, 80, 80);
    const cols = Number(style.gridColumn.split('span ')[1]);
    const rows = Number(style.gridRow.split('span ')[1]);
    return new DOMRect(
      48 + (col - 1) * 122,
      60 + (row - 1) * 100,
      cols * 122 - 28,
      rows * 100 - 28,
    );
  });
  const clock: DesktopItem = {
    id: 'Clock',
    type: 'widget',
    title: 'Clock',
    widgetType: 'clock',
    widgetSize: 'medium',
    position: { col: 0, row: 0 },
  };
  const { store, wrapper } = mountDesktop([[clock, link('A')], [link('Target')]]);
  // jsdom 没有布局：给分页视口一个明确尺寸，行数上限才有确定值。
  const viewport = wrapper.get<HTMLElement>('.desktop-page-viewport').element;
  Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 800 });
  Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 600 });
  window.dispatchEvent(new Event('resize'));
  let hitPage: Element = wrapper.get('[data-page-drop="0"]').element;
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hitPage });
  afterReflowTest = () => Reflect.deleteProperty(document, 'elementFromPoint');
  const dispatch = (type: string, x: number, y: number, target: EventTarget = window) => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
      }),
    );
  };
  return {
    store,
    wrapper,
    dispatch,
    setHitPage: (element: Element) => {
      hitPage = element;
    },
  };
}

it('drags a tile across the paging edge and drops it onto the next page', async () => {
  const { store, wrapper, dispatch, setHitPage } = mountCrossPageDesktop();
  const clock = tile(wrapper, 'Clock');
  dispatch('pointerdown', 60, 70, clock);
  dispatch('pointermove', 70, 70);

  // 停在右侧边缘：450ms 后切到下一页。
  dispatch('pointermove', 780, 300);
  await new Promise((resolve) => setTimeout(resolve, 520));
  await nextTick();
  expect(store.currentPage).toBe(1);

  // 进入目标页并落点。
  setHitPage(wrapper.get('[data-page-drop="1"]').element);
  dispatch('pointermove', 500, 300);
  await new Promise(requestAnimationFrame);
  await nextTick();
  expect(wrapper.find('[data-grid-drop]').exists()).toBe(true);
  const previewSlot = tileSlot(tile(wrapper, 'Clock')).gridColumn;
  const previewRow = tileSlot(tile(wrapper, 'Clock')).gridRow;

  dispatch('pointerup', 500, 300);
  await nextTick();
  expect(store.layout.pages[0]!.some((item) => item.id === 'Clock')).toBe(false);
  expect(store.layout.pages[1]!.some((item) => item.id === 'Clock')).toBe(true);
  // 预览落点与提交后的实际位置一致。
  expect(tileSlot(tile(wrapper, 'Clock')).gridColumn).toBe(previewSlot);
  expect(tileSlot(tile(wrapper, 'Clock')).gridRow).toBe(previewRow);
  expect(store.currentPage).toBe(1);
  expect(store.canRollback).toBe(true);

  // 撤销一次回到原页与原布局。
  expect(store.rollback()).toBe(true);
  expect(store.layout.pages[0]!.some((item) => item.id === 'Clock')).toBe(true);
  expect(store.layout.pages[1]!.some((item) => item.id === 'Clock')).toBe(false);
});

it('returns to the origin page when a cross-page drag is cancelled', async () => {
  const { store, wrapper, dispatch } = mountCrossPageDesktop();
  const clock = tile(wrapper, 'Clock');
  dispatch('pointerdown', 60, 70, clock);
  dispatch('pointermove', 70, 70);
  dispatch('pointermove', 780, 300);
  await new Promise((resolve) => setTimeout(resolve, 520));
  await nextTick();
  expect(store.currentPage).toBe(1);

  dispatch('pointercancel', 780, 300);
  await nextTick();
  expect(store.currentPage).toBe(0);
  expect(store.layout.pages[0]!.some((item) => item.id === 'Clock')).toBe(true);
  expect(store.layout.pages[1]!.some((item) => item.id === 'Clock')).toBe(false);
});

it('clamps the drop position to the visible rows instead of extending the page', async () => {
  const { store, wrapper, dispatch } = mountCrossPageDesktop();
  const clock = tile(wrapper, 'Clock');
  dispatch('pointerdown', 60, 70, clock);
  dispatch('pointermove', 70, 70);
  // 拖到远低于一屏的位置：落点必须回到本页可见的最后一行。
  dispatch('pointermove', 500, 2000);
  await new Promise(requestAnimationFrame);
  await nextTick();
  dispatch('pointerup', 500, 2000);
  await nextTick();

  const position = store.layout.pages[0]!.find((item) => item.id === 'Clock')?.position;
  // 600px 视口 / 100px 行距 = 6 行；组件占 2 行，最靠下只能落在第 5 行（0 基 4）。
  expect(position).toEqual({ col: 4, row: 4 });
});

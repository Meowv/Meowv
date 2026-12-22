import { sceneUpdates } from './sceneUpdates';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  LibraryItems,
} from '@excalidraw/excalidraw/types';
import boardCss from '@excalidraw/excalidraw/index.css?raw';
import editorCss from './editor.css?inline';
import {
  parseScene,
  parseLibrary as validateLibrary,
  readLibrary,
  validateElements,
  validateRasterBlob,
  validateSceneClipboard,
} from './scene';
import { checkPixels } from '@/shared/documents/export';
import { checkDiagram } from '@/core/mermaid/render';
import { closeCompactPanel } from './panels';

export interface BoardMount {
  scene: string;
  library: string;
  theme: 'light' | 'dark';
  active: () => boolean;
  isForeground: () => boolean;
  change: (scene: string) => void;
  updateLibrary: (json: string) => void;
  ready: () => void;
  warning: () => void;
  libraryWarning: () => void;
}

export interface ImageOptions {
  scale: number;
  selected: boolean;
  background: boolean;
}
export interface BoardRuntime {
  flush(): void;
  dispose(): void;
  focus(): void;
  containsFocus(): boolean;
  refresh(): void;
  releaseInput(): void;
  theme(value: 'light' | 'dark'): void;
  image(format: string, options: ImageOptions): Promise<Blob>;
  importLibrary(file: File): Promise<void>;
  importImage(file: File): Promise<void>;
}

// Use one app-distinct family. Chromium does not register @font-face from shadow CSS.
const uiFont = 'Meowv Whiteboard UI';
let fontUsers = 0;
let uiFonts: FontFace[] = [];
function useUiFonts(assets: URL) {
  if (fontUsers++ === 0 && typeof FontFace !== 'undefined') {
    uiFonts = ['Regular', 'Medium', 'SemiBold', 'Bold'].map((name, index) => {
      const face = new FontFace(
        uiFont,
        `url("${new URL('fonts/Assistant/Assistant-' + name + '.woff2', assets).href}")`,
        {
          weight: String(400 + 100 * index),
          display: 'swap',
        },
      );
      document.fonts.add(face);
      return face;
    });
  }
  return () => {
    if (--fontUsers === 0) {
      uiFonts.forEach((face) => document.fonts.delete(face));
      uiFonts = [];
    }
  };
}

const assets = new URL(
  import.meta.env.BASE_URL + 'assets/whiteboard/',
  window.location.origin + '/',
);

export async function mountWhiteboard(
  host: HTMLElement,
  options: BoardMount,
): Promise<BoardRuntime | undefined> {
  Object.assign(window, { EXCALIDRAW_ASSET_PATH: assets.href });
  const lib = await import('@excalidraw/excalidraw');
  async function parseLibrary(blob: Blob) {
    return lib.loadLibraryFromBlob(
      new Blob([await readLibrary(blob)], { type: 'application/json' }),
    );
  }
  const scene = parseScene(options.scene);
  if (!options.active() || !host.isConnected) return;
  const loaded = await lib.loadFromBlob(
    new Blob([JSON.stringify(scene)], { type: 'application/vnd.excalidraw+json' }),
    null,
    null,
  );
  let library: LibraryItems = [];
  if (options.library)
    library = await parseLibrary(new Blob([options.library], { type: 'application/json' }));
  if (!options.active() || !host.isConnected) return;
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent =
    boardCss
      .replace(/@font-face\s*\{[^}]*\}/g, '')
      .replace(/"?\bAssistant\b"?/g, '"' + uiFont + '"')
      .replaceAll(':root[dir=ltr]', ':host([dir=ltr])')
      .replaceAll(':root[dir=rtl]', ':host([dir=rtl])')
      .replaceAll(':root', ':host') + editorCss;
  const mount = document.createElement('div');
  mount.className = 'meowv-whiteboard-editor';
  host.dir = 'ltr';
  host.lang = 'zh-CN';
  shadow.append(style, mount);
  const releaseFonts = useUiFonts(assets);
  const root = createRoot(mount);
  type BoardApi = ExcalidrawImperativeAPI & {
    insertLocalImage(file: File): Promise<void>;
    releaseInput(): void;
  };
  let api: BoardApi | undefined;
  const serializeLibrary = (items: LibraryItems) =>
    JSON.stringify(validateLibrary(lib.serializeLibraryAsJSON(items)));
  const updates = sceneUpdates();
  let viewport = '';
  let dead = false,
    previous = '',
    initialized = false;
  const props: ExcalidrawProps & {
    validateLocalImage: typeof validateRasterBlob;
    validateDiagram: typeof checkDiagram;
    validateLibraryDrop: (json: string) => string;
    validateLibrary: (items: LibraryItems) => void;
  } = {
    initialData: {
      ...loaded,
      appState: {
        ...loaded.appState,
        ...scene.appState,
        gridSize: scene.appState.gridSize ?? loaded.appState?.gridSize,
        zoom: scene.appState.zoom as NonNullable<typeof loaded.appState>['zoom'],
      },
      libraryItems: library,
      scrollToContent: false,
    },
    theme: options.theme,
    langCode: 'zh-CN',
    handleKeyboardGlobally: false,
    autoFocus: false,
    aiEnabled: false,
    validateLocalImage: validateRasterBlob,
    validateDiagram: checkDiagram,
    validateLibrary: serializeLibrary,
    validateLibraryDrop: (json) => JSON.stringify(validateLibrary(json)),
    async onPaste(data, event) {
      if (!options.active() || !options.isForeground() || !shadow.activeElement) return false;
      try {
        validateSceneClipboard(data);
        if (event?.clipboardData?.files.length) {
          if (event.clipboardData.files.length !== 1) return false;
          await validateRasterBlob(event.clipboardData.files[0]!);
        }
        return options.active() && options.isForeground() && !!shadow.activeElement;
      } catch {
        return false;
      }
    },
    validateEmbeddable: false,
    onLinkOpen: (_, event) => event.preventDefault(),
    UIOptions: {
      canvasActions: {
        export: false,
        loadScene: false,
        saveToActiveFile: false,
        saveAsImage: false,
        toggleTheme: false,
      },
    },
    excalidrawAPI(instance) {
      api = instance as typeof api;
    },
    onChange(elements, state, files) {
      if (dead || state.isLoading) return;
      const stamp = [
        lib.getSceneVersion(elements),

        state.viewBackgroundColor,
        state.gridSize,
        Object.keys(files).length,
      ].join(':');
      const position = [state.scrollX, state.scrollY, state.zoom.value].join(':');
      const changed = stamp !== previous;
      if (!changed && position === viewport) return;
      viewport = position;
      previous = stamp;
      if (!initialized) {
        initialized = true;
        options.ready();
        return;
      }
      updates.schedule(changed, () => {
        try {
          const json = JSON.parse(lib.serializeAsJSON(elements, state, files, 'local'));
          json.appState = {
            viewBackgroundColor: state.viewBackgroundColor,
            scrollX: state.scrollX,
            scrollY: state.scrollY,
            zoom: state.zoom,
            gridSize: state.gridSize,
          };
          options.change(JSON.stringify(parseScene(JSON.stringify(json))));
        } catch {
          options.warning();
        }
      });
    },
    onLibraryChange(items) {
      if (dead || !initialized) return;
      try {
        options.updateLibrary(serializeLibrary(items));
      } catch {
        options.libraryWarning();
      }
    },
  };
  let frame: number | undefined;
  let panelFocusFrame: number | undefined;
  function refresh() {
    if (dead || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (options.active()) api?.refresh();
    });
  }
  // ResizeObserver in Excalidraw covers size, not moving a window via transform.
  const stop = new AbortController();
  for (const type of ['pointerenter', 'pointerdown']) {
    mount.addEventListener(type, () => api?.refresh(), { capture: true, signal: stop.signal });
  }
  // Keep OS text/IME and other applications' shortcuts separate from this editor.
  const onlyForeground = (event: Event) => {
    if (!options.active() || !options.isForeground()) event.stopPropagation();
  };
  for (const event of [
    'keydown',
    'copy',
    'cut',
    'paste',
    'gesturestart',
    'gesturechange',
    'gestureend',
    'touchmove',
  ]) {
    mount.addEventListener(event, onlyForeground, { capture: true, signal: stop.signal });
  }
  mount.addEventListener(
    'keydown',
    (event) => {
      const board = api;
      if (!board || dead || !options.active() || !options.isForeground()) return;
      closeCompactPanel(event, mount, board.getAppState(), (panel, trigger) => {
        if (panel === 'library') board.toggleSidebar({ name: 'default', force: false });
        else
          board.updateScene({
            appState: { openMenu: null },
            captureUpdate: lib.CaptureUpdateAction.NEVER,
          });

        if (panelFocusFrame !== undefined) cancelAnimationFrame(panelFocusFrame);
        panelFocusFrame = requestAnimationFrame(() => {
          panelFocusFrame = undefined;
          if (dead || !options.active() || !options.isForeground()) return;
          const target =
            trigger?.isConnected && trigger.getClientRects().length
              ? trigger
              : mount.querySelector<HTMLElement>('.excalidraw[tabindex]');
          target?.focus({ preventScroll: true });
        });
      });
    },
    { capture: true, signal: stop.signal },
  );
  const releaseInput = () => api?.releaseInput();
  mount.addEventListener(
    'focusout',
    (event) => {
      if (!(event.relatedTarget instanceof Node && mount.contains(event.relatedTarget)))
        releaseInput();
    },
    { signal: stop.signal },
  );
  mount.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') event.stopPropagation();
    },
    { signal: stop.signal },
  );
  function draw() {
    root.render(
      createElement(
        lib.Excalidraw,
        props,
        createElement(
          lib.MainMenu,
          null,
          createElement(lib.MainMenu.DefaultItems.SearchMenu),
          createElement(lib.MainMenu.DefaultItems.Help),
          createElement(lib.MainMenu.DefaultItems.ChangeCanvasBackground),
          createElement(lib.MainMenu.DefaultItems.ClearCanvas),
        ),
      ),
    );
  }
  draw();
  return {
    flush: updates.flush,
    dispose() {
      if (dead) return;
      updates.cancel();
      dead = true;
      stop.abort();
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (panelFocusFrame !== undefined) cancelAnimationFrame(panelFocusFrame);
      root.unmount();
      mount.remove();
      style.remove();
      releaseFonts();
      api = undefined;
    },
    focus() {
      if (!dead && options.active() && options.isForeground() && !shadow.activeElement)
        mount.querySelector<HTMLElement>('.excalidraw[tabindex]')?.focus({ preventScroll: true });
    },
    containsFocus: () => !dead && !!shadow.activeElement,
    refresh,
    releaseInput,
    theme(value) {
      props.theme = value;
      if (!dead) draw();
    },
    async importLibrary(file) {
      const items = await parseLibrary(file);
      if (api && !dead && options.active())
        await api.updateLibrary({ libraryItems: items, merge: true, openLibraryMenu: true });
    },
    async importImage(file) {
      if (!api || dead || !options.active()) throw new Error();
      await validateRasterBlob(file);
      if (!api || dead || !options.active()) throw new Error();
      await api.insertLocalImage(file);
    },
    async image(format, { scale, selected, background }) {
      if (!api || dead) throw new Error();
      if (format !== 'png' && format !== 'svg') throw new Error();
      const state = api.getAppState();
      const elements = lib
        .getNonDeletedElements(api.getSceneElements())
        .filter((el) => !selected || state.selectedElementIds[el.id]);
      validateElements(elements);
      if (!elements.length) throw new Error();
      const [x, y, x2, y2] = lib.getCommonBounds(elements);
      checkPixels(x2 - x + 24, y2 - y + 24, scale);
      const args = {
        elements,
        files: api.getFiles(),
        appState: {
          ...state,
          exportEmbedScene: false,
          exportScale: scale,
          exportBackground: background,
        },
      };
      if (format === 'png')
        return lib.exportToBlob({
          ...args,
          mimeType: 'image/png',
          getDimensions(width: number, height: number) {
            checkPixels(width, height, scale);
            return { width: width * scale, height: height * scale, scale };
          },
        });
      const svg = await lib.exportToSvg({ ...args, renderEmbeddables: false });
      return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    },
  };
}

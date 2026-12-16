import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  LibraryItems,
} from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import { parseScene, validateElements, type BoardWindow } from './scene';
import { checkPixels } from '@/shared/documents/export';

Object.assign(window, { EXCALIDRAW_ASSET_PATH: location.origin + '/assets/whiteboard/' });
(window as BoardWindow).mountBoard = async (options) => {
  const lib = await import('@excalidraw/excalidraw');
  async function parseLibrary(blob: Blob) {
    if (blob.size > 5 * 1024 ** 2) throw new Error();
    const items = await lib.loadLibraryFromBlob(blob);
    if (items.length > 300) throw new Error();
    for (const item of items) validateElements(item.elements);
    return items;
  }
  const scene = parseScene(options.scene);
  if (!options.active()) throw new Error();
  const loaded = await lib.loadFromBlob(
    new Blob([JSON.stringify(scene)], { type: 'application/vnd.excalidraw+json' }),
    null,
    null,
  );
  let library: LibraryItems = [];
  if (options.library)
    library = await parseLibrary(new Blob([options.library], { type: 'application/json' }));
  if (!options.active()) throw new Error();
  const root = createRoot(document.getElementById('board')!);
  let api: ExcalidrawImperativeAPI | undefined;
  let dead = false,
    previous = '',
    initialized = false;
  const props: ExcalidrawProps = {
    initialData: {
      ...loaded,
      appState: {
        ...loaded.appState,
        ...scene.appState,
        zoom: scene.appState.zoom as NonNullable<typeof loaded.appState>['zoom'],
      },
      libraryItems: library,
      scrollToContent: false,
    },
    theme: options.theme,
    langCode: 'zh-CN',
    handleKeyboardGlobally: false,
    autoFocus: true,
    onPaste(data) {
      try {
        if (data.mixedContent?.some((item) => item.type === 'imageUrl')) return false;
        if (data.elements || data.files)
          parseScene(
            JSON.stringify({
              type: 'excalidraw',
              version: 2,
              elements: data.elements ?? [],
              files: data.files ?? {},
            }),
          );
        return true;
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
      api = instance;
    },
    onChange(elements, state, files) {
      if (dead || state.isLoading) return;
      const stamp = [
        lib.getSceneVersion(elements),
        state.scrollX,
        state.scrollY,
        state.zoom.value,
        state.viewBackgroundColor,
        state.gridSize,
        Object.keys(files).length,
      ].join(':');
      if (stamp === previous) return;
      previous = stamp;
      if (!initialized) {
        initialized = true;
        options.ready();
        return;
      }
      try {
        const json = JSON.parse(lib.serializeAsJSON(elements, state, files, 'local'));
        json.appState = {
          viewBackgroundColor: state.viewBackgroundColor,
          scrollX: state.scrollX,
          scrollY: state.scrollY,
          zoom: state.zoom,
          gridSize: state.gridSize,
        };
        const value = JSON.stringify(json);
        parseScene(value);
        options.change(value);
      } catch {
        options.warning();
      }
    },
    onLibraryChange(items) {
      if (dead || !initialized) return;
      try {
        for (const item of items) validateElements(item.elements);
        const json = lib.serializeLibraryAsJSON(items);
        if (new Blob([json]).size > 5 * 1024 ** 2 || items.length > 300) throw new Error();
        options.updateLibrary(json);
      } catch {
        options.warning();
      }
    },
  };
  function draw() {
    root.render(
      createElement(
        lib.Excalidraw,
        props,
        createElement(
          lib.MainMenu,
          null,
          createElement(lib.MainMenu.DefaultItems.ChangeCanvasBackground),
          createElement(lib.MainMenu.DefaultItems.ClearCanvas),
        ),
      ),
    );
  }
  const stop = new AbortController();
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.keyCode === 229 || !(e.ctrlKey || e.metaKey)) return;
      if (['s', 'o'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key.toLowerCase() === 's') options.save(e.shiftKey);
        else options.open();
      }
    },
    { capture: true, signal: stop.signal },
  );
  document.addEventListener(
    'drop',
    (e) => {
      if (e.dataTransfer?.files.length) {
        e.stopImmediatePropagation();
        e.preventDefault();
        options.drop(e);
      }
    },
    { capture: true, signal: stop.signal },
  );
  draw();
  return {
    dispose() {
      if (dead) return;
      dead = true;
      stop.abort();
      root.unmount();
      api = undefined;
    },
    theme(value) {
      props.theme = value;
      if (!dead) draw();
    },
    async importLibrary(file) {
      const items = await parseLibrary(file);
      if (api && !dead)
        await api.updateLibrary({ libraryItems: items, merge: true, openLibraryMenu: true });
    },
    async image(format) {
      if (!api || dead) throw new Error();
      const elements = lib.getNonDeletedElements(api.getSceneElements());
      if (!elements.length) throw new Error();
      const [x, y, x2, y2] = lib.getCommonBounds(elements);
      checkPixels(x2 - x + 24, y2 - y + 24);
      const args = {
        elements,
        files: api.getFiles(),
        appState: { ...api.getAppState(), exportEmbedScene: false, exportScale: 1 },
      };
      if (format === 'png')
        return lib.exportToBlob({
          ...args,
          mimeType: 'image/png',
          getDimensions(width: number, height: number) {
            checkPixels(width, height);
            return { width, height, scale: 1 };
          },
        });
      const svg = await lib.exportToSvg({ ...args, renderEmbeddables: false });
      return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    },
  };
};

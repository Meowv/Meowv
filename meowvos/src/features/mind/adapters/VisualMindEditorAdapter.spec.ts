import { afterEach, expect, it, vi } from 'vitest';
import type { MindElixirData, Theme } from 'mind-elixir';
import { VisualMindEditorAdapter } from './VisualMindEditorAdapter';

const move = vi.hoisted(() => vi.fn());
vi.mock('mind-elixir', () => ({
  default: class {
    readonly container = document.createElement('div');
    readonly bus = { addListener: vi.fn() };
    readonly move = move;
    readonly selectNode = vi.fn();
    private root!: HTMLElement;
    nodeData!: MindElixirData['nodeData'];
    constructor({ el }: { el: HTMLElement }) {
      el.append(this.container);
    }
    init({ nodeData }: MindElixirData) {
      this.nodeData = nodeData;
      this.root = Object.assign(document.createElement('me-tpc'), { nodeObj: nodeData });
      this.container.append(this.root);
    }
    undo() {}
    redo() {}
    findEle() {
      return this.root;
    }
    destroy() {
      this.container.remove();
    }
  },
}));

let adapter: VisualMindEditorAdapter | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  adapter?.dispose();
  host?.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function start() {
  let notify!: () => void;
  const disconnect = vi.fn();
  const observe = vi.fn();
  const frames = new Map<number, FrameRequestCallback>();
  let last = 0;
  const tick = () => {
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(0);
    }
  };
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.set(++last, fn);
    return last;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));

  // The adapter reads the initial layout as it attaches its observer.
  let viewport = { width: 1060, height: 559 };
  const oldWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!;
  const oldHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!;
  Object.defineProperties(Element.prototype, {
    clientWidth: { configurable: true, get: () => viewport.width },
    clientHeight: { configurable: true, get: () => viewport.height },
  });
  host = document.body.appendChild(document.createElement('div'));
  adapter = new VisualMindEditorAdapter();
  try {
    adapter.mount(host, { nodeData: { id: 'root', topic: '中心主题' } }, 'both', {} as Theme, {
      onChange: vi.fn(),
      onSelect: vi.fn(),
    });
  } finally {
    Object.defineProperties(Element.prototype, { clientWidth: oldWidth, clientHeight: oldHeight });
  }
  const canvas = host.firstElementChild as HTMLElement;
  const topic = canvas.querySelector('me-tpc')!;
  Object.defineProperties(canvas, {
    clientWidth: { get: () => viewport.width },
    clientHeight: { get: () => viewport.height },
  });
  canvas.getBoundingClientRect = () =>
    new DOMRect(100, 200, viewport.width * 0.75, viewport.height * 0.75);
  topic.getBoundingClientRect = () => new DOMRect(250, 275, 123, 46.5);
  return {
    resize(width: number, height: number) {
      viewport = { width, height };
      notify();
    },
    tick,
    frames,
    canvas,
    observe,
    disconnect,
  };
}

it('keeps the live text editor in view without moving focus and coalesces resize notifications', () => {
  const fixture = start();
  expect(fixture.observe).toHaveBeenCalledWith(fixture.canvas);
  const input = fixture.canvas.appendChild(document.createElement('div'));
  input.id = 'input-box';
  input.tabIndex = 0;
  input.focus();
  input.getBoundingClientRect = () => new DOMRect(460, 368.75, 129, 41.25);

  fixture.resize(720, 330);
  fixture.resize(600, 250);
  expect(fixture.frames.size).toBe(1);
  fixture.tick();
  expect(move).toHaveBeenCalledExactlyOnceWith(-68, -46);
  expect(document.activeElement).toBe(input);
});

it('ignores hidden measurements and cancels pending viewport work when the runtime is disposed', () => {
  const fixture = start();
  fixture.resize(0, 0);
  fixture.tick();
  expect(move).not.toHaveBeenCalled();
  fixture.resize(600, 250);
  expect(fixture.frames.size).toBe(1);
  adapter?.dispose();
  expect(fixture.disconnect).toHaveBeenCalledOnce();
  expect(fixture.frames.size).toBe(0);
  fixture.resize(560, 300);
  fixture.tick();
  expect(move).not.toHaveBeenCalled();
});

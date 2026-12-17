import { expect, it, vi } from 'vitest';
import { closeCompactPanel } from './panels';

const shapeState: Parameters<typeof closeCompactPanel>[2] = {
  openMenu: 'shape',
  openSidebar: null,
  openPopup: null,
  openDialog: null,
  contextMenu: null,
  editingTextElement: null,
  editingLinearElement: null,
  croppingElementId: null,
  multiElement: null,
  newElement: null,
};
function mount(compact = true) {
  const board = document.createElement('div');
  board.innerHTML = `
    <div class="excalidraw ${compact ? 'excalidraw--mobile' : ''}">
      <label class="sidebar-trigger__label-element"><input type="checkbox" checked></label>
      <div class="App-bottom-bar">
        <section class="App-mobile-menu"></section>
        <footer class="App-toolbar-content"><button class="ToolIcon--selected"></button></footer>
      </div>
    </div>
  `;
  return board;
}
const escape = (init: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init });

it('closes the compact shape panel and identifies its focus return button', () => {
  const board = mount();
  const close = vi.fn();
  const event = escape();
  closeCompactPanel(event, board, shapeState, close);
  expect(event.defaultPrevented).toBe(true);
  expect(close).toHaveBeenCalledExactlyOnceWith(
    'shape',
    board.querySelector('button.ToolIcon--selected'),
  );
});

it('closes the library alone when the compact shape panel is also visible', () => {
  const board = mount();
  const close = vi.fn();
  const stacked = { ...shapeState, openSidebar: { name: 'default', tab: 'library' } };
  closeCompactPanel(escape(), board, stacked, close);
  expect(close).toHaveBeenCalledExactlyOnceWith('library', board.querySelector('input'));
  closeCompactPanel(escape(), board, shapeState, close);
  expect(close.mock.calls.map(([panel]) => panel)).toEqual(['library', 'shape']);
});

it.each([
  ['color picker', { openPopup: 'elementStroke' as const }],
  ['modal help', { openDialog: { name: 'help' as const } }],
  ['crop session', { croppingElementId: 'element' }],
  ['editor sidebar search', { openSidebar: { name: 'default', tab: 'search' } }],
])('leaves Escape to the native %s', (_, state) => {
  const event = escape();
  const close = vi.fn();
  closeCompactPanel(event, mount(), { ...shapeState, ...state }, close);
  expect(event.defaultPrevented).toBe(false);
  expect(close).not.toHaveBeenCalled();
});

it('does not interrupt IME or interfere with normal-width panels', () => {
  const composing = escape({ isComposing: true });
  const wide = escape();
  const close = vi.fn();
  closeCompactPanel(composing, mount(), shapeState, close);
  closeCompactPanel(wide, mount(false), shapeState, close);
  expect(composing.defaultPrevented).toBe(false);
  expect(wide.defaultPrevented).toBe(false);
  expect(close).not.toHaveBeenCalled();
});

it('does not close multiple layers from holding down Escape', () => {
  const event = escape({ repeat: true });
  const close = vi.fn();
  closeCompactPanel(event, mount(), shapeState, close);
  expect(event.defaultPrevented).toBe(true);
  expect(close).not.toHaveBeenCalled();
});

import type { AppState } from '@excalidraw/excalidraw/types';

type PanelState = Pick<
  AppState,
  | 'openMenu'
  | 'openSidebar'
  | 'openPopup'
  | 'openDialog'
  | 'contextMenu'
  | 'editingTextElement'
  | 'editingLinearElement'
  | 'croppingElementId'
  | 'multiElement'
  | 'newElement'
>;

export function closeCompactPanel(
  event: KeyboardEvent,
  mount: HTMLElement,
  state: PanelState,
  close: (panel: 'shape' | 'library', trigger: HTMLElement | null) => void,
): void {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    !mount.querySelector('.excalidraw--mobile') ||
    state.openMenu === 'canvas' ||
    state.openPopup ||
    state.openDialog ||
    state.contextMenu ||
    state.editingTextElement ||
    state.editingLinearElement ||
    state.croppingElementId ||
    state.multiElement ||
    state.newElement ||
    mount.querySelector('.Dialog')
  )
    return;

  const sidebar = state.openSidebar;
  // 素材库覆盖画布属性时，先退素材库。搜索侧边栏仍由 Excalidraw 自己处理。
  const library = sidebar?.name === 'default' && (sidebar.tab ?? 'library') === 'library';
  const shape = state.openMenu === 'shape' && mount.querySelector('.App-mobile-menu');
  if (!library && (sidebar || !shape)) return;

  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;

  const trigger = mount.querySelector<HTMLElement>(
    library
      ? '.sidebar-trigger__label-element input:checked'
      : '.App-bottom-bar .App-toolbar-content button.ToolIcon--selected',
  );
  close(library ? 'library' : 'shape', trigger);
}

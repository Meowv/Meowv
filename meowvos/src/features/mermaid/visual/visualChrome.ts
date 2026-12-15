import { visimerZh as TEXT_TRANSLATIONS } from '@/i18n/visimer';
import { defaultT } from '@/i18n';
import type { MermaidAddAction } from './capabilities';

const COARSE_POINTER =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);

export interface VisualChromeSession {
  readonly selection: readonly string[];
  readonly addAction: MermaidAddAction | null;
  readonly supportsConnectSelection: boolean;
  addEntity(): boolean;
  beginTouchConnect(): void;
}

export function translateVisualText(value: string): string {
  const exact = TEXT_TRANSLATIONS[value];
  if (exact) return exact;
  const color = value.match(/^(Fill|Border|Text|Stroke):\s*(.+)$/u);
  if (color) {
    const prefix = TEXT_TRANSLATIONS[color[1] ?? ''] ?? color[1];
    const suffix = color[2] === 'default' ? defaultT('mermaid.default') : color[2];
    return `${prefix}：${suffix}`;
  }
  return value;
}

function localizeElement(element: Element): void {
  const titled = [
    ...(element.hasAttribute('title') ? [element] : []),
    ...element.querySelectorAll('[title]'),
  ];
  for (const target of titled) {
    if (!(target instanceof HTMLElement) && !(target instanceof SVGElement)) continue;
    const title = target.getAttribute('title');
    if (title) {
      const next = translateVisualText(title);
      if (next !== title) target.setAttribute('title', next);
    }
  }

  const selectors = [
    '.mw-popover-panel-title',
    '.mw-popover-section-title',
    '.mw-cell-label',
    '.mw-plus-menu button',
  ];
  for (const target of element.matches(selectors.join(','))
    ? [element]
    : [...element.querySelectorAll(selectors.join(','))]) {
    const current = target.textContent?.trim() ?? '';
    const original = target.getAttribute('data-mermaid-original-text') ?? current;
    if (!target.hasAttribute('data-mermaid-original-text')) {
      target.setAttribute('data-mermaid-original-text', original);
    }
    const next = translateVisualText(original);
    if (target.textContent !== next) target.textContent = next;
  }
}

function createExtraButton(
  className: string,
  glyph: string,
  title: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `mw-popover-btn text mermaid-visual-extra ${className}`;
  button.textContent = glyph;
  button.title = title;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function enhancePopover(popover: HTMLElement, session: VisualChromeSession): void {
  localizeElement(popover);
  const hasSelection = session.selection.length === 1;

  if (
    hasSelection &&
    session.addAction &&
    !popover.querySelector('[data-mermaid-action="add-entity"]')
  ) {
    const button = createExtraButton(
      'mermaid-visual-extra--add',
      '＋',
      session.addAction.label,
      () => {
        session.addEntity();
        popover.remove();
      },
    );
    button.dataset.mermaidAction = 'add-entity';
    const deleteButton = popover.querySelector('.mw-popover-btn.danger');
    popover.insertBefore(button, deleteButton);
  }

  if (
    hasSelection &&
    COARSE_POINTER &&
    session.supportsConnectSelection &&
    !popover.querySelector('[data-mermaid-action="connect"]')
  ) {
    const button = createExtraButton(
      'mermaid-visual-extra--connect',
      '↗',
      defaultT('mermaid.connect'),
      () => {
        session.beginTouchConnect();
        popover.remove();
      },
    );
    button.dataset.mermaidAction = 'connect';
    const deleteButton = popover.querySelector('.mw-popover-btn.danger');
    popover.insertBefore(button, deleteButton);
  }
}

export function installVisualChrome(
  container: HTMLElement,
  session: VisualChromeSession,
): { dispose(): void } {
  const enhance = (root: ParentNode = container) => {
    if (root instanceof Element) localizeElement(root);
    const popovers =
      root instanceof HTMLElement && root.matches('.mw-popover')
        ? [root, ...root.querySelectorAll<HTMLElement>('.mw-popover')]
        : [...root.querySelectorAll<HTMLElement>('.mw-popover')];
    for (const popover of popovers) {
      enhancePopover(popover, session);
    }
    const menus =
      root instanceof HTMLElement && root.matches('.mw-plus-menu')
        ? [root, ...root.querySelectorAll<HTMLElement>('.mw-plus-menu')]
        : [...root.querySelectorAll<HTMLElement>('.mw-plus-menu')];
    for (const menu of menus) {
      localizeElement(menu);
    }
  };

  const observer =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (node instanceof Element) enhance(node);
              else if (node.parentElement) enhance(node.parentElement);
            }
            if (record.type === 'attributes' && record.target instanceof Element) {
              localizeElement(record.target);
            }
          }
        });

  observer?.observe(container, {
    attributes: true,
    attributeFilter: ['title'],
    childList: true,
    subtree: true,
  });
  enhance();

  return {
    dispose() {
      observer?.disconnect();
    },
  };
}

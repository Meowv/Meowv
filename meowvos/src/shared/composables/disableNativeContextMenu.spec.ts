import { expect, it } from 'vitest';
import { disableNativeContextMenu } from './disableNativeContextMenu';

function fireContextMenu(target: EventTarget): MouseEvent {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function withFixture(run: (root: HTMLElement, child: HTMLElement) => void): void {
  const root = document.createElement('div');
  const child = document.createElement('button');
  root.appendChild(child);
  document.body.appendChild(root);
  try {
    run(root, child);
  } finally {
    root.remove();
  }
}

it('blocks the native menu on any area, including form controls', () => {
  const restore = disableNativeContextMenu(window);
  try {
    withFixture((root, child) => {
      const input = document.createElement('input');
      root.appendChild(input);
      expect(fireContextMenu(child).defaultPrevented).toBe(true);
      expect(fireContextMenu(input).defaultPrevented).toBe(true);
      expect(fireContextMenu(document.body).defaultPrevented).toBe(true);
    });
  } finally {
    restore();
  }
});

it('keeps custom handlers and propagation intact', () => {
  const restore = disableNativeContextMenu(window);
  const seen: string[] = [];
  const onWindow = () => seen.push('window');
  window.addEventListener('contextmenu', onWindow);
  try {
    withFixture((root, child) => {
      root.addEventListener('contextmenu', () => seen.push('parent'));
      child.addEventListener('contextmenu', (event) => {
        seen.push('custom');
        expect(event.defaultPrevented).toBe(true);
      });
      expect(fireContextMenu(child).defaultPrevented).toBe(true);
      expect(seen).toEqual(['custom', 'parent', 'window']);
    });
  } finally {
    window.removeEventListener('contextmenu', onWindow);
    restore();
  }
});

it('does not disturb custom menus that stop propagation', () => {
  const restore = disableNativeContextMenu(window);
  try {
    withFixture((root, child) => {
      let calls = 0;
      root.addEventListener('contextmenu', () => {
        calls += 1;
      });
      child.addEventListener('contextmenu', (event) => {
        calls += 1;
        event.stopPropagation();
      });
      expect(fireContextMenu(child).defaultPrevented).toBe(true);
      expect(calls).toBe(1);
    });
  } finally {
    restore();
  }
});

it('restores native behaviour after disposal', () => {
  const restore = disableNativeContextMenu(window);
  restore();
  withFixture((_root, child) => {
    expect(fireContextMenu(child).defaultPrevented).toBe(false);
  });
});

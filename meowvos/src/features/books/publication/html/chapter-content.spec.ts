import { expect, it } from 'vitest';
import { attachChapter, sanitizeHtml } from './chapter-content';
it('uses separate trees for concurrent chapter slots', () => {
  const slots = [0, 1].map(() => {
    const host = document.createElement('div');
    const viewport = document.createElement('article');
    attachChapter(host, viewport);
    viewport.innerHTML = sanitizeHtml(
      '<p>chapter</p><img src="https://example.test/image"><style>:host{color:red}</style>',
    );
    return { host, viewport };
  });
  expect(slots[0].viewport.getRootNode()).not.toBe(slots[1].viewport.getRootNode());
  for (const { host, viewport } of slots) {
    expect(host.querySelector('p')).toBeNull();
    expect(viewport.querySelector('p')?.textContent).toBe('chapter');
    expect(viewport.innerHTML).not.toContain(':host');
    expect(viewport.querySelector('img')).toBeNull();
  }
});

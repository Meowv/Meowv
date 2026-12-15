import { expect, it } from 'vitest';
import { parseScene, emptyScene } from './scene';
const rect = { type: 'rectangle', id: 'a', x: 0, y: 0, width: 100, height: 100 };
const scene = (elements: unknown[], files = {}) =>
  JSON.stringify({
    ...JSON.parse(emptyScene),
    elements,
    files,
    appState: {
      zoom: { value: 2 },
      scrollY: 64,
      openMenu: 'canvas',
      activeTool: { type: 'ellipse' },
    },
  });
it('keeps drawing and viewport only', () => {
  const doc = parseScene(scene([rect]));
  expect(doc.elements).toEqual([rect]);
  expect(doc.appState).toMatchObject({ scrollY: 64, zoom: { value: 2 } });
  expect(doc.appState).not.toHaveProperty('activeTool');
  expect(doc.appState).not.toHaveProperty('openMenu');
});
it('blocks unknown versions, embeds, external links, malformed geometry and active attachments', () => {
  for (const text of [
    '{}',
    scene([rect, rect]),
    scene([{ ...rect, type: 'iframe' }]),
    scene([{ ...rect, link: 'https://example.org' }]),
    scene([{ ...rect, width: 1e9 }]),
    scene([{ ...rect, points: [[0, 'a']] }]),
    scene([], {
      a: { id: 'a', mimeType: 'image/svg+xml', dataURL: 'data:image/svg+xml;base64,AAAA' },
    }),
  ])
    expect(() => parseScene(text)).toThrow();
});

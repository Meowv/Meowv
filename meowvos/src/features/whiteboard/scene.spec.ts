import { describe, expect, it } from 'vitest';
import {
  emptyScene,
  parseLibrary,
  parseScene,
  readLibrary,
  validateRasterBlob,
  validateSceneClipboard,
} from './scene';

const rect = { type: 'rectangle', id: 'a', x: 0, y: 0, width: 100, height: 100 };
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xk0YAAAAASUVORK5CYII=';
const picture = { ...rect, id: 'picture', type: 'image', fileId: 'asset', scale: [1, 1] };
const pngFile = { id: 'asset', mimeType: 'image/png', dataURL: 'data:image/png;base64,' + png };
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

describe('whiteboard scene data', () => {
  it('keeps native drawing and viewport fields without host-only metadata', () => {
    const doc = parseScene(scene([{ ...rect, customData: { label: 'Inert' }, futureField: true }]));
    expect(doc.elements).toEqual([rect]);
    expect(doc.appState).toMatchObject({ scrollY: 64, zoom: { value: 2 } });
    expect(doc.appState).not.toHaveProperty('activeTool');
    expect(doc.appState).not.toHaveProperty('openMenu');
    expect(parseScene(scene([{ ...rect, type: 'magicframe', name: '旧框' }])).elements).toEqual([
      { ...rect, type: 'frame', name: '旧框' },
    ]);
  });

  it('preserves ordinary paths, bindings and local raster images', () => {
    const arrow = {
      ...rect,
      id: 'b',
      type: 'arrow',
      points: [
        [0, 0],
        [160, 80],
      ],
      elbowed: true,
      endBinding: { elementId: rect.id, focus: 0, gap: 6, fixedPoint: [0.5, 0.5] },
      endArrowhead: 'triangle',
      fixedSegments: [{ start: [0, 0], end: [100, 0], index: 0 }],
    };
    const doc = parseScene(scene([rect, arrow, picture], { asset: pngFile }));
    expect(doc.elements).toEqual([rect, arrow, picture]);
    expect(doc.files.asset).toMatchObject(pngFile);
  });

  it('rejects unsupported content, malformed geometry and invalid raster attachments', () => {
    for (const value of [
      '{}',
      scene([rect, rect]),
      scene([{ ...rect, type: 'iframe' }]),
      scene([{ ...rect, type: 'embeddable' }]),
      scene([{ ...rect, link: 'https://example.org' }]),
      scene([{ ...rect, width: 1e9 }]),
      scene([{ ...rect, strokeColor: 12 }]),
      scene([{ ...rect, id: 'constructor' }]),
      scene([{ ...rect, type: 'line', points: [[0, 'a']] }]),
      scene([
        {
          ...rect,
          type: 'line',
          points: [
            [0, 0],
            [1e9, 1],
          ],
        },
      ]),
      scene([{ ...rect, type: 'text', text: '你好', originalText: ['你好'] }]),
      scene([picture]),
      scene([picture], { asset: { ...pngFile, dataURL: 'https://example.org/photo.png' } }),
      scene([picture], { asset: { ...pngFile, dataURL: 'data:image/png;base64,AAAA' } }),
      scene([picture], { asset: { ...pngFile, mimeType: 'image/svg+xml' } }),
    ])
      expect(() => parseScene(value)).toThrow();
  });

  it('does not pass invalid coordinates or grid values to the editor', () => {
    const doc = parseScene(
      JSON.stringify({
        ...JSON.parse(emptyScene),
        appState: { scrollX: 1e12, scrollY: 1e12, zoom: { value: 200 }, gridSize: 1e-10 },
      }),
    );
    expect(doc.appState).toMatchObject({
      scrollX: 0,
      scrollY: 0,
      zoom: { value: 1 },
      gridSize: null,
    });
  });
});

describe('whiteboard library and clipboard', () => {
  it('imports supported legacy and current local library shapes', async () => {
    const old = { type: 'excalidrawlib', version: 1, library: [[rect]] };
    const item = {
      id: 'item',
      name: '形状',
      status: 'unpublished',
      created: 100,
      elements: [rect],
    };
    const next = { type: 'excalidrawlib', version: 2, libraryItems: [item] };
    expect(parseLibrary(JSON.stringify(old))).toMatchObject({ version: 1, libraryItems: [[rect]] });
    expect(JSON.parse(await readLibrary(new Blob([JSON.stringify(next)])))).toEqual(next);
    for (const elements of [[picture], [{ ...rect, type: 'embeddable' }]])
      expect(() =>
        parseLibrary(JSON.stringify({ ...next, libraryItems: [{ ...item, elements }] })),
      ).toThrow();
    expect(() =>
      parseLibrary(
        JSON.stringify({ ...next, libraryItems: Array.from({ length: 301 }, () => item) }),
      ),
    ).toThrow();
  });

  it('allows local drawing and text on the clipboard, not unvalidated creation lanes', () => {
    expect(() =>
      validateSceneClipboard({ elements: [picture], files: { asset: pngFile } }),
    ).not.toThrow();
    expect(() => validateSceneClipboard({ text: '一段文本' })).not.toThrow();
    expect(() =>
      validateSceneClipboard({ mixedContent: [{ type: 'text', value: '段落' }] }),
    ).not.toThrow();
    for (const data of [
      { text: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
      { mixedContent: [{ type: 'imageUrl', value: 'https://example.org/photo.png' }] },
      { files: { asset: { ...pngFile, dataURL: 'https://example.org/photo.png' } } },
      { programmaticAPI: true, elements: [rect] },
      { elements: [{ ...rect, customData: { source: 'clipboard' } }] },
    ])
      expect(() => validateSceneClipboard(data)).toThrow();
  });

  it('verifies native clipboard image headers and caps dimensions before decode', async () => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    await expect(
      validateRasterBlob(new Blob([bytes], { type: 'image/png' })),
    ).resolves.toBeUndefined();
    await expect(validateRasterBlob(new Blob([bytes], { type: 'image/jpeg' }))).rejects.toThrow();
    new DataView(bytes.buffer).setUint32(16, 20000);
    await expect(validateRasterBlob(new Blob([bytes], { type: 'image/png' }))).rejects.toThrow();
  });
});

describe('local SVG import', () => {
  const svg = (children: string) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' + children + '</svg>';

  it('projects simple shapes, text and valid internal raster references', async () => {
    const { sanitizeLocalSvg } = await import('./imageImport');
    const result = sanitizeLocalSvg(
      svg(
        '<defs><style>.shape { fill: red }</style>' +
          '<symbol id="raster"><image href="' +
          pngFile.dataURL +
          '" width="100%" height="100%"/></symbol></defs>' +
          '<g transform="translate(4 16) rotate(-20 8 8)">' +
          '<path class="shape" stroke="none" style="fill: blue" d="M0 0 L10 10 Z"/>' +
          '<text x="10" y="20" style="white-space: pre;">你好</text><use href="#raster"/></g>',
      ),
    );
    expect(result).toMatchObject({ width: 100, height: 100 });
    expect(result.svg).toContain('<path stroke="none" fill="blue"');
    expect(result.svg).toContain('你好');
    expect(result.svg).not.toMatch(/<style|class=|fill: red/);
    expect(result.svg).toContain('href="#raster"');
  });

  it('requires bounded dimensions and an offline subset', async () => {
    const { sanitizeLocalSvg } = await import('./imageImport');
    for (const value of [
      svg('<image href="https://example.org/photo.png"/>'),
      svg('<use href="https://example.org/icon.svg#shape"/>'),
      svg('<use href="#missing-symbol"/>'),
      svg('<foreignObject/>'),
      svg('<path fill="url(https://example.org/paint.svg)" d="M0 0 L10 10"/>'),
      svg('<g transform="translate(1e15)"/>'),
      svg('<rect/>').replace('100 100', '24000 24000'),
      '<!DOCTYPE svg>' + svg('<rect/>'),
    ])
      expect(() => sanitizeLocalSvg(value)).toThrow();
  });
});

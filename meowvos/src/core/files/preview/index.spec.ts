import { describe, expect, it, vi } from 'vitest';
import {
  createPreviewTextReader,
  displaySize,
  playableGif,
  inspectPreview,
  PREVIEW_LIMITS,
} from './index';

const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZ0AAAAASUVORK5CYII=',
    'base64',
  ),
);
const gif = Uint8Array.from(
  Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
);

const avif = Uint8Array.from(
  Buffer.from(
    'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAdAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAQAAAAEAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAlbWRhdAoGGAz/2wCAMhMYAAAAUAAAQAKaZ7gPU9cjPrKY',
    'base64',
  ),
);

describe('inspectPreview', () => {
  it('requires expected file bytes and reports natural dimensions for an allow-listed raster', async () => {
    await expect(inspectPreview(new File([png], 'sample.PNG'))).resolves.toEqual({
      kind: 'image',
      mime: 'image/png',
      width: 1,
      height: 1,
      animated: false,
    });
    await expect(inspectPreview(new File([gif], 'sample.gif'))).resolves.toEqual({
      kind: 'image',
      mime: 'image/gif',
      width: 1,
      height: 1,
      animated: true,
    });
    await expect(inspectPreview(new File(['ordinary notes'], 'sample.png'))).resolves.toEqual({
      kind: 'info',
      reason: 'unrecognized',
    });
    await expect(inspectPreview(new File([png], 'sample.webp'))).resolves.toEqual({
      kind: 'info',
      reason: 'unrecognized',
    });
  });

  it('bounds the display bitmap separately from a phone photo', async () => {
    const photo = png.slice();
    const header = new DataView(photo.buffer);
    header.setUint32(16, 4032);
    header.setUint32(20, 3024);
    await expect(inspectPreview(new File([photo], 'phone.png'))).resolves.toMatchObject({
      kind: 'image',
    });
    const size = displaySize(4032, 3024);
    expect(size.resizeWidth * size.resizeHeight).toBeLessThanOrEqual(
      PREVIEW_LIMITS.displayMaxPixels,
    );
    expect(displaySize(12000, 1)).toEqual({ resizeWidth: 4096, resizeHeight: 1 });
  });

  it('checks all GIF frames before native playback', async () => {
    const second = gif.slice(gif.indexOf(0x2c));
    const animation = new File([gif.slice(0, -1), second], 'test.gif');
    expect(await playableGif(animation)).toBe(true);
    second[5] = 2;
    expect(await playableGif(new File([gif.slice(0, -1), second], 'bad.gif'))).toBe(false);
  });

  it('rejects conflicting MIME declarations', async () => {
    await expect(
      inspectPreview(new File([png], 'photo.png', { type: 'image/jpeg' })),
    ).resolves.toEqual({ kind: 'info', reason: 'unrecognized' });
  });

  it('reads dimensions associated with the primary item of a real still AVIF fixture', async () => {
    await expect(inspectPreview(new File([avif], 'sample.avif'))).resolves.toEqual({
      kind: 'image',
      mime: 'image/avif',
      width: 16,
      height: 16,
      animated: false,
    });
  });

  it('requires matching HEIF brands and primary dimensions before decoding', async () => {
    expect(await inspectPreview(new File([avif], 'fake.heic'))).toMatchObject({ kind: 'info' });
    const data = avif.slice();
    for (const pos of [8, 16]) data.set(new TextEncoder().encode('heic'), pos);
    expect(
      await inspectPreview(new File([data], 'header.heif', { type: 'image/heic' })),
    ).toMatchObject({ kind: 'image', width: 16, height: 16 });
  });

  it('recognizes the format but rejects oversized source dimensions before browser decode', async () => {
    const large = png.slice();
    new DataView(large.buffer).setUint32(16, PREVIEW_LIMITS.imageMaxSide + 1);
    await expect(inspectPreview(new File([large], 'large.png'))).resolves.toEqual({
      kind: 'info',
      reason: 'limit',
    });
    const file = new File([png], 'large.png');
    Object.defineProperty(file, 'size', { value: PREVIEW_LIMITS.imageBytes + 1 });
    const slice = vi.spyOn(file, 'slice');
    await expect(inspectPreview(file)).resolves.toEqual({ kind: 'info', reason: 'limit' });
    expect(slice).not.toHaveBeenCalled();
  });

  it.each([
    ['design.floorplan.json', 'unsupported'],
    ['example.svgz', 'unsafe'],
    ['example.mhtml', 'unsafe'],
    ['example.hta', 'unsafe'],
    ['example.pem', 'unsafe'],
    ['.env.local', 'unsafe'],
    ['example.dotx', 'office'],
    ['example.xlsm', 'officeMacro'],
  ] as const)('leaves %s as metadata without reading its content', async (name, reason) => {
    const file = new File(['placeholder'], name);
    const slice = vi.spyOn(file, 'slice');
    await expect(inspectPreview(file)).resolves.toEqual({ kind: 'info', reason });
    expect(slice).not.toHaveBeenCalled();
  });

  it('rejects active markup media types and recognizable markup regardless of a benign suffix', async () => {
    await expect(
      inspectPreview(new File(['notes'], 'sample.txt', { type: 'text/html' })),
    ).resolves.toEqual({
      kind: 'info',
      reason: 'unsafe',
    });
    await expect(
      inspectPreview(new File(['<html><title>notes</title></html>'], 'sample.txt')),
    ).resolves.toEqual({
      kind: 'info',
      reason: 'unsafe',
    });
    await expect(
      inspectPreview(new File(['<?xml version="1.0"?><note>hello</note>'], 'sample.xml')),
    ).resolves.toEqual({
      kind: 'text',
      encoding: 'utf-8',
    });
  });

  it.each([
    [
      'page.html',
      'text/html',
      '<!DOCTYPE html><html><body><script>alert(1)</script></body></html>',
    ],
    ['page.htm', 'text/html', '<html><body>hi</body></html>'],
    [
      'page.xhtml',
      'application/xhtml+xml',
      '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"/>',
    ],
    ['sheet.xsl', 'application/xslt+xml', '<?xml version="1.0"?><xsl:stylesheet version="1.0"/>'],
  ])('shows %s as inert source text instead of rendering it', async (name, type, content) => {
    await expect(inspectPreview(new File([content], name, { type }))).resolves.toEqual({
      kind: 'text',
      encoding: 'utf-8',
    });
  });

  it('measures SVG roots from declared sizes, viewBox or the replaced-element default', async () => {
    const svg = (markup: string, name = 'icon.svg', type = 'image/svg+xml') =>
      inspectPreview(new File([markup], name, { type }));
    await expect(
      svg('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 12 8"/>'),
    ).resolves.toEqual({
      kind: 'image',
      mime: 'image/svg+xml',
      width: 120,
      height: 80,
      animated: false,
    });
    await expect(
      svg('<?xml version="1.0"?>\n<!-- note --><svg viewBox="0 0 24 12"><rect/></svg>', 'icon.SVG'),
    ).resolves.toMatchObject({ kind: 'image', width: 24, height: 12 });
    await expect(svg('<svg width="2in" height="1in"/>', 'icon.svg', '')).resolves.toMatchObject({
      width: 192,
      height: 96,
    });
    await expect(svg('<svg width="100" viewBox="0 0 10 5"/>')).resolves.toMatchObject({
      width: 100,
      height: 50,
    });
    await expect(svg('<svg/>')).resolves.toMatchObject({ width: 300, height: 150 });
    for (const [markup, reason, type] of [
      ['<html><body><svg/></body></html>', 'unrecognized', 'image/svg+xml'],
      ['<svg width="99999" height="10"/>', 'limit', 'image/svg+xml'],
      ['<svg/>', 'unrecognized', 'text/plain'],
    ] as const)
      await expect(svg(markup, 'icon.svg', type)).resolves.toEqual({ kind: 'info', reason });
  });

  it('recognizes eligible text using a bounded probe and refuses binary text candidates', async () => {
    const file = new File(['a'.repeat(PREVIEW_LIMITS.sniffBytes + 4)], 'sample.log');
    const slice = vi.spyOn(file, 'slice');
    await expect(inspectPreview(file)).resolves.toEqual({ kind: 'text', encoding: 'utf-8' });
    expect(slice).toHaveBeenCalledExactlyOnceWith(0, PREVIEW_LIMITS.sniffBytes);
    await expect(
      inspectPreview(new File([new Uint8Array([0, 0, 4])], 'sample.log')),
    ).resolves.toEqual({
      kind: 'info',
      reason: 'unrecognized',
    });
    await expect(
      inspectPreview(new File([new Uint8Array([255, 254, 97, 0])], 'sample.txt')),
    ).resolves.toEqual({
      kind: 'text',
      encoding: 'utf-16le',
    });
  });

  it('uses container bytes as an eligibility hint, not a claim that the browser can decode', async () => {
    const wav = new Uint8Array(44);
    wav.set(new TextEncoder().encode('RIFF'), 0);
    wav.set(new TextEncoder().encode('WAVEfmt '), 8);
    await expect(inspectPreview(new File([wav], 'sample.wav'))).resolves.toEqual({
      kind: 'media',
      mime: 'audio/wav',
      media: 'audio',
    });
    await expect(inspectPreview(new File([wav], 'sample.mp4'))).resolves.toEqual({
      kind: 'info',
      reason: 'unrecognized',
    });
    await expect(inspectPreview(new File(['incomplete audio'], 'sample.ogg'))).resolves.toEqual({
      kind: 'info',
      reason: 'unrecognized',
    });
  });

  it('distinguishes read failure and abort', async () => {
    const file = new File(['text'], 'sample.log');
    vi.spyOn(file, 'slice').mockReturnValue({
      arrayBuffer: () => Promise.reject(new DOMException('file unavailable', 'NotReadableError')),
    } as Blob);
    await expect(inspectPreview(file)).resolves.toEqual({ kind: 'info', reason: 'read-failed' });
    const abort = new AbortController();
    abort.abort();
    await expect(inspectPreview(file, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('createPreviewTextReader', () => {
  it('keeps UTF-8 character boundaries across slices without reading earlier bytes again', async () => {
    const prefix = 'a'.repeat(PREVIEW_LIMITS.textChunkBytes - 1);
    const file = new File([`${prefix}🙂结尾`], 'sample.txt');
    const slice = vi.spyOn(file, 'slice');
    const reader = createPreviewTextReader(file, 'utf-8');
    const a = await reader.readNext();
    const b = await reader.readNext();
    expect(a).toEqual({
      text: prefix,
      bytesRead: PREVIEW_LIMITS.textChunkBytes,
      done: false,
      truncated: false,
    });
    expect(b).toEqual({ text: '🙂结尾', bytesRead: file.size, done: true, truncated: false });
    expect(slice.mock.calls).toEqual([
      [0, PREVIEW_LIMITS.textChunkBytes],
      [PREVIEW_LIMITS.textChunkBytes, file.size],
    ]);
  });

  it('discards an incomplete trailing character at the preview budget and never reads past it', async () => {
    const prefix = 'a'.repeat(PREVIEW_LIMITS.textMaxBytes - 1);
    const file = new File([`${prefix}🙂`], 'sample.log');
    const slice = vi.spyOn(file, 'slice');
    const reader = createPreviewTextReader(file, 'utf-8');
    let result = await reader.readNext();
    while (!result.done) result = await reader.readNext();
    expect(result).toMatchObject({
      bytesRead: PREVIEW_LIMITS.textMaxBytes,
      done: true,
      truncated: true,
    });
    expect(result.text.endsWith('a')).toBe(true);
    expect(slice.mock.calls.at(-1)?.[1]).toBe(PREVIEW_LIMITS.textMaxBytes);
  });

  it('surfaces encoding and abort failures rather than silently replacing text or reading another chunk', async () => {
    const terminal = createPreviewTextReader(
      new File([new Uint8Array([0xe2, 0x82])], 'sample.log'),
      'utf-8',
    );
    await expect(terminal.readNext()).rejects.toBeInstanceOf(TypeError);
    const controller = new AbortController();
    const file = new File(['abc'], 'sample.txt');
    const slice = vi.spyOn(file, 'slice');
    const reader = createPreviewTextReader(file, 'utf-8', controller.signal);
    controller.abort();
    await expect(reader.readNext()).rejects.toMatchObject({ name: 'AbortError' });
    expect(slice).not.toHaveBeenCalled();
  });
});

it.each([
  ['a.pdf', '%PDF-1.7', 'info'],
  ['a.docx', 'PK\x03\x04', 'archive'],
  ['a.pptx', 'PK\x03\x04', 'archive'],
  ['a.xlsx', 'PK\x03\x04', 'archive'],
  ['a.epub', 'PK\x03\x04', 'archive'],
  ['a.cbz', 'PK\x03\x04', 'archive'],
  ['a.zip', 'PK\x05\x06', 'archive'],
  ['a.js', 'const x=1', 'text'],
  ['a.py', '#!/usr/bin/python', 'text'],
  ['a.mmd', 'graph TD', 'text'],
  ['a.md', '# Title', 'text'],
  ['a.pdf', 'invalid', 'info'],
  ['a.zip', 'invalid', 'info'],
  ['a.js', '-----BEGIN PRIVATE KEY-----', 'info'],
])('checks file bytes before dispatching %s', async (name, data, kind) => {
  expect((await inspectPreview(new File([data], name))).kind).toBe(kind);
});

it('requires a PDF signature, end marker, matching declaration and size budget', async () => {
  const text = '%PDF-1.7\n%stub\n%%EOF\n';
  expect(await inspectPreview(new File([text], 'report.PDF', { type: 'application/pdf' }))).toEqual(
    { kind: 'pdf' },
  );
  for (const f of [
    new File([text], 'x.pdf', { type: 'text/plain' }),
    new File(['not a pdf\n%%EOF'], 'x.pdf'),
    new File(['%PDF-1.7\n'], 'x.pdf'),
  ])
    expect(await inspectPreview(f)).toEqual({ kind: 'info', reason: 'unrecognized' });
});

describe('font inspection', () => {
  function header(ext: string, expanded = 64) {
    const data = new DataView(new ArrayBuffer(80));
    data.setUint32(0, { ttf: 65536, otf: 0x4f54544f, woff: 0x774f4646, woff2: 0x774f4632 }[ext]!);
    if (ext.startsWith('woff')) {
      data.setUint32(4, 65536);
      data.setUint32(8, 80);
      data.setUint16(12, 1);
      data.setUint32(16, expanded);
    } else data.setUint16(4, 1);
    return data.buffer;
  }
  it.each(['ttf', 'otf', 'woff', 'woff2'])(
    'checks %s signature, size and MIME before browser decoding',
    async (ext) => {
      const name = 'demo.' + ext.toUpperCase();
      const bytes = header(ext);
      await expect(
        inspectPreview(new File([bytes], name, { type: 'font/' + ext })),
      ).resolves.toEqual({ kind: 'font' });
      for (const file of [
        new File([bytes.slice(0, 9)], name),
        new File([header(ext === 'ttf' ? 'otf' : 'ttf')], name),
        new File([bytes], name, { type: 'image/png' }),
      ])
        await expect(inspectPreview(file)).resolves.toEqual({
          kind: 'info',
          reason: 'unrecognized',
        });
    },
  );
  it('rejects excessive expansion and leaves collections blocked', async () => {
    await expect(
      inspectPreview(new File([header('woff2', PREVIEW_LIMITS.fontBytes + 1)], 'demo.woff2')),
    ).resolves.toEqual({ kind: 'info', reason: 'limit' });
    await expect(inspectPreview(new File([header('ttf')], 'demo.ttc'))).resolves.toEqual({
      kind: 'info',
      reason: 'unsafe',
    });
  });
});

describe('preview format registry', () => {
  it.each([
    'Dockerfile',
    'README',
    'Makefile',
    'LICENSE',
    '.gitignore',
    '.editorconfig',
    'a.sln',
    'x.props',
    'x.targets',
    'x.jsonl',
    'x.ndjson',
    'x.vtt',
    'x.srt',
  ])('recognizes %s by name after text validation', async (name) => {
    expect(await inspectPreview(new File(['hello'], name))).toMatchObject({ kind: 'text' });
    expect(await inspectPreview(new File([Uint8Array.of(0)], name))).toMatchObject({
      kind: 'info',
    });
  });
  it.each([
    ['data.csv', 'application/vnd.ms-excel', 'a,b'],
    ['data.csv', 'text/csv', 'a,b'],
    ['code.ts', 'video/mp2t', 'export const n=1'],
  ])('accepts only text for %s with %s', async (name, type, content) => {
    expect(await inspectPreview(new File([content], name, { type }))).toMatchObject({
      kind: 'text',
    });
    for (const data of [
      Uint8Array.of(208, 207, 17, 224, 161, 177, 26, 225, 0),
      new Uint8Array(188),
      '<svg/>',
    ]) {
      expect(await inspectPreview(new File([data], name, { type }))).toMatchObject({
        kind: 'info',
      });
    }
  });
  it('does not broaden MIME exceptions or sensitive names', async () => {
    for (const name of ['secret', '.env.csv', 'id_rsa.ts', 'other.txt']) {
      expect(
        await inspectPreview(new File(['x,y'], name, { type: 'application/vnd.ms-excel' })),
      ).toMatchObject({ kind: 'info' });
    }
  });
  it('validates Windows bitmap storage and embedded icon dimensions', async () => {
    const bitmap = new Uint8Array(58);
    bitmap.set([66, 77, 58]);
    bitmap[10] = 54;
    bitmap[14] = 40;
    bitmap[18] = bitmap[22] = bitmap[26] = 1;
    bitmap[28] = 24;
    expect(await inspectPreview(new File([bitmap], 'x.bmp'))).toMatchObject({
      kind: 'image',
      width: 1,
      height: 1,
    });
    bitmap[30] = 1;
    expect(await inspectPreview(new File([bitmap], 'x.bmp'))).toMatchObject({ kind: 'info' });
    const dir = new Uint8Array(22);
    dir[2] = dir[4] = dir[6] = dir[7] = 1;
    dir[14] = png.length;
    dir[18] = 22;
    expect(await inspectPreview(new File([dir, png], 'x.ico'))).toMatchObject({
      kind: 'image',
      frame: { offset: 22 },
    });
    dir[6] = 2;
    expect(await inspectPreview(new File([dir, png], 'x.ico'))).toMatchObject({ kind: 'info' });
  });
  it('checks container brands, FLAC stream info and ADTS frame length', async () => {
    const flac = new Uint8Array(43);
    flac.set([102, 76, 97, 67, 128, 0, 0, 34, 0, 16, 0, 16]);
    flac[18] = 10;
    for (const [ext, data] of [
      ['flac', flac],
      ['aac', Uint8Array.of(255, 241, 80, 128, 1, 31, 252, 1)],
      ['mov', '\0\0\0\x10ftypqt  0000'],
      ['m4v', '\0\0\0\x10ftypM4V 0000'],
    ] as const) {
      expect(await inspectPreview(new File([data], 'x.' + ext))).toMatchObject({ kind: 'media' });
      expect(await inspectPreview(new File(['hello'], 'x.' + ext))).toMatchObject({ kind: 'info' });
    }
  });
});

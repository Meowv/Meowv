import { expect, it } from 'vitest';
import { markdownBlob, readText } from './text';
it.each(['utf-8', 'utf-8-bom', 'utf-16le', 'utf-16be'] as const)(
  'preserves %s when saving',
  async (encoding) => {
    const text = '中文🐈';
    const original = markdownBlob(text, encoding);
    const decoded = await readText(original, true);
    expect(decoded).toEqual({ text, encoding });
    expect(await markdownBlob(decoded.text, decoded.encoding).arrayBuffer()).toEqual(
      await original.arrayBuffer(),
    );
  },
);
it.each([
  [214, 208, 206, 196],
  [255, 254, 65],
  [0, 1],
])('refuses invalid editor input %s', async (...bytes) => {
  await expect(readText(new Blob([new Uint8Array(bytes)]), true)).rejects.toMatchObject({
    code: 'unsupported',
  });
});

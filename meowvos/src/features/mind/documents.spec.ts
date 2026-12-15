import { it, expect } from 'vitest';
import { validateTree, checkOutline, readMind } from './documents';
const root = { topic: '根', id: 'root' };
it('keeps node ids, style and collapsed branches', () => {
  const data = {
    nodeData: {
      ...root,
      children: [{ id: 'child', topic: '子', expanded: false, style: { color: '#444' } }],
    },
  };
  expect(validateTree(data)).toMatchObject(data);
});
it('rejects duplicate ids, cycles, deep trees, active HTML, remote images and unsafe CSS', () => {
  const deep = Array.from({ length: 55 }, (_, i) => i).reduce(
    (node, id) => ({ topic: '深', id: String(id), children: [node] }),
    root,
  );
  for (const node of [
    { ...root, children: [root] },
    deep,
    { ...root, dangerouslySetInnerHTML: '<b>evil</b>' },
    { ...root, style: { background: 'url(https://example.org)' } },
    { ...root, image: { url: 'https://example.org' } },
    { ...root, hyperLink: 'javascript:alert(1)' },
  ]) {
    expect(() => validateTree({ nodeData: node as never })).toThrow();
  }
  expect(() => checkOutline('A'.repeat(200001))).toThrow();
});
it('does not coerce a different schema to a visual document', async () => {
  await expect(
    readMind(new File(['{"schemaVersion":2,"type":"markdown","markdown":"test"}'], 'a.json')),
  ).rejects.toThrow();
});
it('separates local images without mutating the open editor', async () => {
  const { mapAssets } = await import('./documents');
  const { DEFAULT_MIND_SETTINGS } = await import('./types');
  const image = { url: 'data:image/png;base64,AAAA', width: 42, height: 32 };
  const doc = {
    type: 'visual' as const,
    settings: DEFAULT_MIND_SETTINGS,
    visualData: { nodeData: { ...root, image } },
  };
  const packed = mapAssets.separate(doc);
  expect(JSON.stringify(packed.content)).not.toContain('base64');
  expect(packed.assets.root).toBe(image.url);
  expect(mapAssets.restore(packed.content, packed.assets)).toEqual(doc);
});
it('refuses oversized exports even if the images would compress well', async () => {
  const { writeMind } = await import('./documents');
  const { DEFAULT_MIND_SETTINGS } = await import('./types');
  const image = { url: 'data:image/png;base64,' + 'A'.repeat(2600000), width: 20, height: 20 };
  const children = Array.from({ length: 5 }, (_, i) => ({ id: 'n' + i, topic: '图片', image }));
  const doc = {
    type: 'visual' as const,
    settings: DEFAULT_MIND_SETTINGS,
    visualData: { nodeData: { ...root, children } },
  };
  const info = { id: 'test', title: '测试', createdAt: 0, updatedAt: 0, revision: '1' };
  for (const format of ['mind', 'json'])
    await expect(writeMind(doc, info, format)).rejects.toThrow();
});

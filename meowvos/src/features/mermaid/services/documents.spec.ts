import { expect, it, vi } from 'vitest';
import { saveAs } from '@/core/files/browser';
import { diagramError, markdownDiagrams, readDiagram, writeDiagram } from './documents';
import { checkDiagram } from '@/core/mermaid/render';
const info = { id: 'test', title: '图', createdAt: 1, updatedAt: 2, revision: 'r' };
it('round trips source and safe options through text and structured diagrams', async () => {
  for (const ext of ['mmd', 'mermaid', 'json']) {
    const source = 'graph TD\n A-->B';
    const blob = await writeDiagram(
      { source, configText: '{"theme":"dark","securityLevel":"loose"}' },
      info,
      ext,
    );
    const restored = await readDiagram(
      new File([blob], ext === 'json' ? 'a.mermaid.json' : 'a.' + ext),
    );
    expect(restored.source).toBe(source);
    expect(JSON.parse(restored.configText)).toEqual({ theme: 'dark' });
  }
});
it('rejects embedded directives, active content, oversized source and malformed documents', async () => {
  for (const code of [
    '%%{init:{}}%%',
    'click X call evil()',
    '<script>',
    'X@{ img: "https://example.org" }',
    'A'.repeat(200001),
  ])
    expect(() => checkDiagram(code)).toThrow();
  await expect(readDiagram(new File(['{"schemaVersion":2}'], 'x.mermaid.json'))).rejects.toThrow();
});

it('localizes parser errors and limits navigation to the current document', () => {
  expect(diagramError('Parse error on line 3: A[中文', 5)).toEqual({
    line: 3,
    message: '第 3 行附近有语法错误',
  });
  expect(diagramError('line 6', 4).line).toBe(4);
  expect(diagramError('invalid input', 1)).toEqual({
    line: 0,
    message: '图表无法渲染，请检查源码和配置。',
  });
  expect(diagramError('图表过大，请精简后重试。', 1).message).toContain('图表过大');
});

it.each(['diagram.mermaid.json', 'diagram.mmd'])(
  'reopens a diagram saved under the selected name %s',
  async (name) => {
    const diagram = { source: 'graph TD\nA-->B', configText: '{}' };
    const info = { id: 'test', title: 'diagram', revision: '', createdAt: 1, updatedAt: 2 };
    let saved = new File([], name);
    vi.stubGlobal('showSaveFilePicker', async () => ({
      name,
      getFile: async () => saved,
      createWritable: async () => ({
        write: async (blob: Blob) => {
          saved = new File([blob], name);
        },
        close: vi.fn(),
      }),
    }));
    try {
      const result = await saveAs(
        (selected) => writeDiagram(diagram, info, selected.split('.').at(-1)!),
        'diagram.mmd',
      );
      expect(result.status).toBe('saved');
      expect(await readDiagram(saved)).toEqual(diagram);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it('按顺序提取多个代码块，并保留导出时的配置', async () => {
  const first = await writeDiagram(
    { source: 'graph TD\nA-->B', configText: '{"theme":"forest"}' },
    info,
    'md',
  );
  const blocks = await markdownDiagrams(new File([first, '\n~~~mermaid\ngraph LR\n~~~\n'], 'a.md'));
  expect(blocks.map((x) => x.source)).toEqual(['graph TD\nA-->B', 'graph LR']);
  expect(JSON.parse(blocks[0].configText)).toEqual({ theme: 'forest' });
  expect(blocks[1].configText).toBe('{}');
});

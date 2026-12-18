import { expect, it, vi } from 'vitest';
import { saveAs } from '@/core/files/browser';
import { readDiagram, writeDiagram } from './documents';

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

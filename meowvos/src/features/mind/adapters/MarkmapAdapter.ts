import type { Markmap } from 'markmap-view';
import { sanitizeMindHtml } from '../security';

interface MarkmapNode {
  content: string;
  children: MarkmapNode[];
}

function sanitizeTree(node: MarkmapNode): MarkmapNode {
  node.content = sanitizeMindHtml(node.content);
  node.children.forEach(sanitizeTree);
  return node;
}

export class MarkmapAdapter {
  private generation = 0;
  private instance: Markmap | null = null;
  async mount(svg: SVGSVGElement, markdown: string, color: string): Promise<void> {
    const mark = ++this.generation;
    const [{ Transformer }, { Markmap }] = await Promise.all([
      import('markmap-lib'),
      import('markmap-view'),
    ]);
    if (this.generation !== mark) return;
    const transformer = new Transformer([]);
    const { root } = transformer.transform(markdown);
    this.dispose();
    this.instance = Markmap.create(
      svg,
      {
        autoFit: true,
        duration: 0,
        maxWidth: 240,
        color: () => color,
      },
      sanitizeTree(root),
    );
  }

  fit(): Promise<void> | undefined {
    return this.instance?.fit();
  }
  zoomIn(): Promise<void> | undefined {
    return this.instance?.rescale(1.15);
  }
  zoomOut(): Promise<void> | undefined {
    return this.instance?.rescale(0.85);
  }
  dispose(): void {
    this.generation++;
    this.instance?.destroy();
    this.instance = null;
  }
}

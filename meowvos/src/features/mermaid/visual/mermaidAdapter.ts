import type { MermaidLike } from '@visimer/dom';
import type { MermaidConfig } from 'mermaid';
import { renderDiagram } from '@/core/mermaid/render';
export function createSerializedMermaidAdapter(start: (source: string) => void): MermaidLike {
  let config: MermaidConfig = {};
  return {
    initialize(options) {
      config = options as MermaidConfig;
    },
    async render(_, code) {
      start(code);
      return { svg: await renderDiagram(code, config) };
    },
    async parse(code) {
      await renderDiagram(code, config, true);
      return true;
    },
  };
}

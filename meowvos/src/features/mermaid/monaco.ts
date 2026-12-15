import { defaultT } from '@/i18n';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
const host = globalThis as typeof globalThis & { MonacoEnvironment?: { getWorker(): Worker } };
host.MonacoEnvironment ??= { getWorker: () => new EditorWorker() };
function registerMermaidLanguage(): void {
  if (monaco.languages.getLanguages().some(({ id }) => id === 'mermaid')) return;
  monaco.languages.register({ id: 'mermaid' });
  monaco.languages.setMonarchTokensProvider('mermaid', {
    tokenizer: {
      root: [
        [
          /^(---|flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|mindmap|timeline|gitGraph|journey|quadrantChart|xychart(?:-beta)?|sankey(?:-beta)?|architecture(?:-beta)?|block(?:-beta)?|packet(?:-beta)?|radar(?:-beta)?|treemap(?:-beta)?|treeView(?:-beta)?|requirement(?:Diagram)?|C4(?:Context|Container|Component|Dynamic|Deployment)|venn(?:-beta)?|wardley(?:-beta)?|cynefin(?:-beta)?|ishikawa(?:-beta)?|railroad(?:-(?:ir|ebnf|abnf|peg)-beta)?|kanban)\b/,
          'keyword',
        ],
        [/\b(subgraph|end|section|participant|title|dateFormat|class|style|click)\b/, 'keyword'],
        [/-->|->>|==>|-\.->|--|::|:/, 'operator'],
        [/\b\d+(?:\.\d+)?\b/, 'number'],
        [/%%.*$/, 'comment'],
        [/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/, 'string'],
      ],
    },
  });
}

registerMermaidLanguage();
export function createEditor(el: HTMLElement, code: string, dark: boolean) {
  return monaco.editor.create(el, {
    value: code,
    language: 'mermaid',
    automaticLayout: true,
    minimap: { enabled: false },
    wordWrap: 'on',
    tabSize: 2,
    fontSize: 14,
    lineNumbersMinChars: 3,
    padding: { top: 16 },
    scrollBeyondLastLine: false,
    theme: dark ? 'vs-dark' : 'vs',
    ariaLabel: defaultT('mermaid.editor'),
  });
}

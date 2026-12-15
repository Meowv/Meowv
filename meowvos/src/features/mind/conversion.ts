import { defaultT } from '@/i18n';
import type { MindElixirData, NodeObj } from 'mind-elixir';

interface OutlineNode {
  topic: string;
  children: OutlineNode[];
}

function cleanInline(value: string): string {
  return value
    .replace(/!?(?:\[([^\]]*)\])\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim();
}

function nodeFromOutline(node: OutlineNode): NodeObj {
  return {
    id: crypto.randomUUID(),
    topic: node.topic || defaultT('mind.untitledNode'),
    children: node.children.map(nodeFromOutline),
  };
}

export function markdownToMind(markdown: string, fallbackTitle: string): MindElixirData {
  const lines = markdown.split(/\r?\n/);
  const root: OutlineNode = { topic: fallbackTitle || defaultT('mind.untitled'), children: [] };
  const stack: Array<{ depth: number; node: OutlineNode }> = [{ depth: 0, node: root }];
  let headingCount = 0;
  let headingDepth = 0;

  for (const raw of lines) {
    const heading = raw.match(/^(#{1,6})\s+(.+)$/);
    const item = raw.match(/^(\s*)(?:[-*+] |\d+\. )(.+)$/);
    if (!heading && !item) continue;
    // 列表层级以最近的标题为基准，否则顶级列表会与同级标题落在同一深度并被弹出栈。
    const depth = heading
      ? heading[1].length
      : headingDepth + 1 + Math.floor(item![1].replace(/\t/g, '  ').length / 2);
    if (stack.length > 48 || lines.length > 2000) throw new Error(defaultT('mind.tooDeep'));
    const node: OutlineNode = { topic: cleanInline(heading?.[2] ?? item![2]), children: [] };
    if (heading) {
      headingDepth = heading[1].length;
      if (heading[1].length === 1) headingCount += 1;
    }
    while (stack.length > 1 && stack.at(-1)!.depth >= depth) stack.pop();
    stack.at(-1)!.node.children.push(node);
    stack.push({ depth, node });
  }

  if (headingCount === 1 && root.children.length === 1) {
    const onlyHeading = root.children[0]!;
    root.topic = onlyHeading.topic;
    root.children = onlyHeading.children;
  }
  const data: MindElixirData = { nodeData: { topic: root.topic, id: crypto.randomUUID() } };
  data.nodeData.children = root.children.map(nodeFromOutline);
  return data;
}

function markdownFromNode(node: NodeObj, depth: number): string[] {
  const topic = node.topic?.trim() || defaultT('mind.untitledNode');
  const linked = node.hyperLink ? `[${topic}](${node.hyperLink})` : topic;
  const line = depth === 1 ? `# ${linked}` : `${'  '.repeat(depth - 2)}- ${linked}`;
  return [line, ...(node.children ?? []).flatMap((child) => markdownFromNode(child, depth + 1))];
}

export function mindToMarkdown(data: MindElixirData): string {
  return markdownFromNode(data.nodeData, 1).join('\n');
}

export function textOutlineToMind(text: string, fallbackTitle: string): MindElixirData {
  return markdownToMind(
    text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => `${line.match(/^\s*/)?.[0].replace(/\t/g, '  ') ?? ''}- ${line.trim()}`)
      .join('\n'),
    fallbackTitle,
  );
}

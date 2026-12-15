import { defaultT } from '@/i18n';
import type { EditorOp, ParseResult } from '@visimer/core';

export interface MermaidAddAction {
  label: string;
  operation: EditorOp;
}

export function visualReadOnly(result: ParseResult): boolean {
  return !result.typeInfo || result.typeInfo.capability !== 'edit';
}

export function addActionFor(result: ParseResult): MermaidAddAction | null {
  if (result.flowchart) {
    return {
      label: defaultT('mermaid.addNode'),
      operation: { type: 'addNode', shape: 'rect', label: defaultT('mermaid.newNode') },
    };
  }
  if (result.sequence) {
    return {
      label: defaultT('mermaid.addParticipant'),
      operation: { type: 'seq.addParticipant', name: defaultT('mermaid.newParticipant') },
    };
  }
  if (result.state) {
    return {
      label: defaultT('mermaid.addState'),
      operation: { type: 'st.addState', label: defaultT('mermaid.newState') },
    };
  }
  if (result.classGraph) {
    return {
      label: defaultT('mermaid.addClass'),
      operation: { type: 'cl.addClass', name: 'NewClass' },
    };
  }
  if (result.er) {
    return {
      label: defaultT('mermaid.addEntity'),
      operation: { type: 'er.addEntity', name: 'NewEntity' },
    };
  }
  if (result.pie) {
    return {
      label: defaultT('mermaid.addSlice'),
      operation: { type: 'pie.addSlice', label: defaultT('mermaid.newSlice'), value: 1 },
    };
  }
  if (result.gantt) {
    return {
      label: defaultT('mermaid.addTask'),
      operation: { type: 'gantt.addTask', name: defaultT('mermaid.newTask'), meta: 'task1, 1d' },
    };
  }
  if (result.lineItems) {
    return {
      label: defaultT('mermaid.addItem'),
      operation: { type: 'li.addItem' },
    };
  }
  return null;
}

export function supportsConnect(result: ParseResult) {
  return (
    !visualReadOnly(result) &&
    !!(result.flowchart || result.state || result.classGraph || result.er)
  );
}

export function selectionSupportsConnect(
  result: ParseResult,
  selection: readonly string[],
): boolean {
  if (!supportsConnect(result) || selection.length !== 1) return false;
  const entity = selection[0];
  if (!entity) return false;
  if (result.flowchart) return entity.startsWith('node:');
  if (result.state) return entity.startsWith('state:');
  if (result.classGraph) return entity.startsWith('class:');
  if (result.er) return entity.startsWith('entity:');
  return false;
}

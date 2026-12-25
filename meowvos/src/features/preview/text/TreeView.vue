<script setup lang="ts">
import type { TreeItem } from './structured';
withDefaults(defineProps<{ nodes: TreeItem[]; depth?: number }>(), { depth: 0 });
</script>
<template>
  <ul>
    <li v-for="(node, i) in nodes" :key="i">
      <details v-if="node.children" :open="depth < 2">
        <summary>{{ node.label }}</summary>
        <TreeView :nodes="node.children" :depth="depth + 1" />
        <span>{{ node.end }}</span>
      </details>
      <span v-else>{{ node.label }}</span>
    </li>
  </ul>
</template>
<style scoped>
ul {
  margin: 0;
  padding: 0 0 0 1.2em;
  list-style: none;
  font: 14px/1.8 var(--font-mono);
  user-select: text;
  overflow-wrap: anywhere;
}
li ul {
  border-inline-start: 1px solid var(--meowv-os-divider);
}
summary {
  cursor: pointer;
  color: var(--meowv-os-accent);
  display: list-item;
}
summary:hover {
  background: var(--meowv-os-hover);
}
</style>

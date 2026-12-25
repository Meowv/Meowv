<script setup lang="ts">
import { computed, ref } from 'vue';
import { isLosslessNumber, stringify } from 'lossless-json';
const props = defineProps<{ value: unknown; label: string; depth: number }>();
const open = ref(props.depth === 0);
const entries = computed(() =>
  props.value !== null && typeof props.value === 'object' && !isLosslessNumber(props.value)
    ? Object.entries(props.value)
    : undefined,
);
</script>
<template>
  <details v-if="entries" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>
      {{ label }} · {{ Array.isArray(value) ? '数组' : '对象' }} ({{ entries.length }})
    </summary>
    <template v-if="open"
      ><JsonNode
        v-for="[key, v] in entries.slice(0, 500)"
        :key="key"
        :label="key"
        :depth="depth + 1"
        :value="v"
      /><small v-if="entries.length > 500">仅显示前 500 项</small></template
    >
  </details>
  <div v-else>{{ label }} · {{ stringify(value) }}</div>
</template>
<style scoped>
details,
div {
  padding-left: 12px;
  overflow-wrap: anywhere;
  user-select: text;
}
summary {
  cursor: pointer;
  color: var(--accent);
}
</style>

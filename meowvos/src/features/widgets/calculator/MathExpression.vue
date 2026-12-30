<script setup lang="ts">
import { computed } from 'vue';
import { tryParseMath } from './calc';
import { lexExpression } from './expressionTokens';
import MathNodeView from './MathNodeView.vue';

const props = defineProps<{ expression: string }>();
const tree = computed(() => tryParseMath(props.expression));
const fallback = computed(() => lexExpression(props.expression));
const symbols: Record<string, string> = {
  '*': '×',
  '/': '÷',
  '-': '−',
  pi: 'π',
  sqrt: '√',
  cbrt: '∛',
  log10: 'log₁₀',
  log2: 'log₂',
  asin: 'sin⁻¹',
  acos: 'cos⁻¹',
  atan: 'tan⁻¹',
  root: '√',
};
</script>

<template>
  <span class="calculator-math">
    <MathNodeView v-if="tree" :node="tree" />
    <template v-else>
      <template v-for="token in fallback" :key="token.start">{{
        symbols[token.text] ?? token.text
      }}</template>
    </template>
  </span>
</template>

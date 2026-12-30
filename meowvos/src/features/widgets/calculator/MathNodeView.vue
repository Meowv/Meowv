<script setup lang="ts">
import { computed } from 'vue';
import type { MathNode } from './calc';

const props = defineProps<{ node: MathNode }>();
const names: Record<string, string> = {
  log: 'ln',
  log10: 'log',
  log2: 'log',
  factorial: '',
  abs: '',
};
const symbols: Record<string, string> = { '-': '−', '*': '×', '/': '÷' };
const name = computed(
  () =>
    names[props.node.text] ??
    (props.node.text.startsWith('a') && props.node.text !== 'abs'
      ? props.node.text.slice(1)
      : props.node.text),
);
const exponent = computed(() => (props.node.kind === 'literal' ? props.node.text.split('e') : []));
</script>

<template>
  <template v-if="node.kind === 'literal'">
    {{ exponent[0]
    }}<template v-if="exponent[1] !== undefined"
      >×10<sup>{{ exponent[1].replace('-', '−') }}</sup></template
    >
  </template>
  <template v-else-if="node.kind === 'constant'">{{
    node.text === 'pi' ? 'π' : node.text
  }}</template>
  <template v-else-if="node.kind === 'binary'">
    <span v-if="node.text === 'root'" class="calculator-radical">
      <sup><MathNodeView :node="node.right" /></sup>
      <span>√</span><span class="calculator-radicand"><MathNodeView :node="node.left" /></span>
    </span>
    <template v-else-if="node.text === 'logbase'"
      >log<sub><MathNodeView :node="node.right" /></sub>(<MathNodeView
        :node="node.left"
      />)</template
    >
    <template v-else-if="node.text === 'revpow'">
      (<MathNodeView :node="node.right" />)<sup><MathNodeView :node="node.left" /></sup>
    </template>
    <template v-else>
      <MathNodeView :node="node.left" />
      <sup v-if="node.text === '^'"
        ><MathNodeView :node="node.right.kind === 'group' ? node.right.operand : node.right"
      /></sup>
      <template v-else
        >{{ symbols[node.text] ?? node.text }}<MathNodeView :node="node.right"
      /></template>
    </template>
  </template>
  <template v-else-if="'operand' in node">
    <template v-if="node.kind === 'group'">(<MathNodeView :node="node.operand" />)</template>
    <template v-else-if="node.kind === 'unary'"
      >{{ symbols[node.text] ?? node.text }}<MathNodeView :node="node.operand"
    /></template>
    <template v-else-if="node.kind === 'postfix'"
      ><MathNodeView :node="node.operand" />{{ node.text }}</template
    >
    <template v-else-if="node.text === 'sqrt' || node.text === 'cbrt'">
      <span class="calculator-radical">
        <sup v-if="node.text === 'cbrt'">3</sup><span>√</span
        ><span class="calculator-radicand"><MathNodeView :node="node.operand" /></span>
      </span>
    </template>
    <span v-else-if="node.text === 'recip'" class="calculator-fraction">
      <span>1</span><span><MathNodeView :node="node.operand" /></span>
    </span>
    <template v-else-if="['exp', 'pow10', 'pow2'].includes(node.text)">
      {{ node.text === 'exp' ? 'e' : node.text === 'pow10' ? '10' : '2'
      }}<sup><MathNodeView :node="node.operand" /></sup>
    </template>
    <template v-else-if="node.text === 'abs'">|<MathNodeView :node="node.operand" />|</template>
    <template v-else-if="node.text === 'factorial'"
      >(<MathNodeView :node="node.operand" />)!</template
    >
    <template v-else>
      {{ name
      }}<sub v-if="node.text === 'log10' || node.text === 'log2'">{{ node.text.slice(3) }}</sub>
      <sup v-else-if="node.text.startsWith('a') && node.text !== 'abs'">−1</sup>(<MathNodeView
        :node="node.operand"
      />)
    </template>
  </template>
</template>

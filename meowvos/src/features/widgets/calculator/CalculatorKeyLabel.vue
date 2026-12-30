<script setup lang="ts">
import { computed } from 'vue';
import type { CalculatorKey } from './calculatorKeys';

const props = defineProps<{ keyInfo: CalculatorKey }>();
const powers: Record<string, readonly [string, string]> = {
  square: ['x', '2'],
  cube: ['x', '3'],
  '^': ['x', 'y'],
  'wrap:exp': ['e', 'x'],
  'wrap:pow10': ['10', 'x'],
  'wrap:pow2': ['2', 'x'],
  reversePower: ['y', 'x'],
};
const power = computed(() => powers[props.keyInfo.action]);
const rootIndex = computed(
  () => ({ 'wrap:sqrt': '', 'wrap:cbrt': '3', root: 'y' })[props.keyInfo.action],
);
const logBase = computed(
  () => ({ 'wrap:log10': '10', 'wrap:log2': '2', logbase: 'y' })[props.keyInfo.action],
);
</script>

<template>
  <span v-if="power"
    >{{ power[0] }}<sup>{{ power[1] }}</sup></span
  >
  <span v-else-if="rootIndex !== undefined" class="calculator-radical">
    <sup v-if="rootIndex">{{ rootIndex }}</sup><span>√</span
    ><span class="calculator-radicand">x</span>
  </span>
  <span v-else-if="logBase"
    >log<sub>{{ logBase }}</sub></span
  >
  <span v-else-if="keyInfo.action === 'wrap:recip'" class="calculator-fraction"
    ><span>1</span><span>x</span></span
  >
  <span v-else-if="keyInfo.action === 'second'">2<sup>nd</sup></span>
  <template v-else>{{ keyInfo.label }}</template>
</template>

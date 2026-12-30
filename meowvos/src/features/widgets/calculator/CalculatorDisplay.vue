<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import type { Angle } from './calc';
import type { CalculatorMode } from './calculatorState';
import type { Radix } from './programmer';
import MathExpression from './MathExpression.vue';
import { prettyExpression } from './useCalculator';
import { MAX_EXPRESSION_LENGTH } from './expressionTokens';

const props = defineProps<{
  mode: CalculatorMode;
  expression: string;
  readout: string;
  preview: string;
  finished: boolean;
  errorLabel?: string;
  angle: Angle;
  radix: Radix;
  hasMemory: boolean;
  t: Translate;
}>();
const emit = defineEmits<{ input: [text: string]; commit: [] }>();
const scroller = ref<HTMLElement>();
const output = ref<HTMLElement>();
const outputText = ref<HTMLElement>();
const editor = ref<HTMLInputElement>();
const editing = ref(false);
const fittedSize = ref<number>();
const science = computed(() => props.mode === 'scientific');
const expressionText = computed(() => prettyExpression(props.expression));
const mainText = computed(() =>
  science.value && !props.finished && !props.errorLabel
    ? props.preview || (props.expression ? '' : '0')
    : props.readout,
);

function fit(): void {
  const box = output.value;
  const value = outputText.value;
  if (!box || !value || !box.clientWidth) return;
  value.style.removeProperty('font-size');
  const naturalWidth = value.offsetWidth;
  const fontSize = parseFloat(getComputedStyle(value).fontSize);
  fittedSize.value =
    naturalWidth > box.clientWidth
      ? Math.max(12, (fontSize * box.clientWidth) / naturalWidth)
      : undefined;
  if (fittedSize.value) value.style.fontSize = fittedSize.value + 'px';
  box.scrollLeft = box.scrollWidth;
}

watch(
  () => [props.expression, mainText.value, props.radix],
  () => {
    if (scroller.value) scroller.value.scrollLeft = scroller.value.scrollWidth;
    fit();
  },
  { flush: 'post' },
);
watch(
  () => props.mode,
  () => {
    editing.value = false;
  },
);
let observer: ResizeObserver | undefined;
onMounted(() => {
  if (output.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(fit);
    observer.observe(output.value);
  }
  fit();
});
onBeforeUnmount(() => observer?.disconnect());

async function edit(): Promise<void> {
  editing.value = true;
  await nextTick();
  editor.value?.focus({ preventScroll: true });
}

function stopEditing(commit = false): void {
  editing.value = false;
  if (commit) emit('commit');
  void nextTick(() => scroller.value?.focus({ preventScroll: true }));
}
</script>

<template>
  <div class="calculator-display">
    <div v-if="science" class="calculator-angle" aria-hidden="true">
      <span>{{ angle.toUpperCase() }}</span><span v-if="hasMemory">M</span>
    </div>
    <input
      v-if="science && editing"
      ref="editor"
      class="calculator-expression-edit"
      data-calculator-editor
      type="text"
      dir="ltr"
      autocomplete="off"
      spellcheck="false"
      :aria-label="t('widget.calculator.editExpression')"
      :maxlength="MAX_EXPRESSION_LENGTH"
      :value="expression"
      @input="emit('input', ($event.target as HTMLInputElement).value)"
      @blur="editing = false"
      @keydown.enter.stop.prevent="stopEditing(true)"
      @keydown.esc.stop.prevent="stopEditing()"
    />
    <div
      v-else
      ref="scroller"
      class="calculator-expression"
      dir="ltr"
      data-calculator-expression
      :tabindex="science ? 0 : undefined"
      :role="science ? 'button' : undefined"
      :aria-label="
        science ? t('widget.calculator.editExpression') + ' ' + expressionText : undefined
      "
      :title="expressionText"
      @click="science && edit()"
      @keydown.enter.stop="science && edit()"
      @keydown.space.stop.prevent="science && edit()"
    >
      <span class="calculator-expression-text">
        <MathExpression v-if="science" :expression="expression" />
        <template v-else>{{ finished || errorLabel ? expressionText : '' }}</template>
      </span>
    </div>
    <div
      ref="output"
      class="calculator-result"
      :class="{ 'calculator-result--preview': science && !finished && !!preview }"
      dir="ltr"
      data-calculator-result
      aria-live="polite"
      :title="errorLabel ?? mainText"
      :tabindex="mode === 'programmer' ? 0 : undefined"
    >
      <span
        ref="outputText"
        class="calculator-result-text"
        :style="{ fontSize: fittedSize && fittedSize + 'px' }"
      >
        {{ mainText }}<sub v-if="mode === 'programmer' && !errorLabel">{{ radix }}</sub>
      </span>
    </div>
    <div v-if="errorLabel" class="calculator-error" role="status">{{ errorLabel }}</div>
  </div>
</template>

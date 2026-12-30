<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import type { Translate } from '@/i18n';

const props = defineProps<{
  t: Translate;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}>();
const code = defineModel<string>({ required: true });
const emit = defineEmits<{ complete: [] }>();
const digits = ref<string[]>(Array(6).fill(''));
const inputs = ref<HTMLInputElement[]>([]);

async function focusDigit(index: number): Promise<void> {
  await nextTick();
  if (props.disabled) return;
  inputs.value[index]?.focus();
  inputs.value[index]?.select();
}
onMounted(() => void focusDigit(0));

function fillDigits(index: number, text: string): void {
  if (props.disabled) return;
  const numbers = text.replace(/[^0-9]/g, '');
  if (!numbers) return;
  // 系统自动填充和完整验证码粘贴均从第一格开始。
  const start = numbers.length >= 6 ? 0 : index;
  const incoming = numbers.slice(0, 6 - start).split('');
  digits.value.splice(start, incoming.length, ...incoming);
  code.value = digits.value.join('');
  void focusDigit(Math.min(start + incoming.length, 5));
  if (digits.value.every(Boolean)) emit('complete');
}

function onInput(index: number, event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!props.disabled && input.value === '') {
    digits.value[index] = '';
    code.value = digits.value.join('');
  } else {
    fillDigits(index, input.value);
  }
  // 即使过滤后没有触发响应式更新，也要移除 DOM 中的非数字字符。
  input.value = digits.value[index] ?? '';
}

function onPaste(index: number, event: ClipboardEvent): void {
  event.preventDefault();
  fillDigits(index, event.clipboardData?.getData('text') ?? '');
}

function deleteDigit(index: number): void {
  const target = digits.value[index] || index === 0 ? index : index - 1;
  digits.value[target] = '';
  code.value = digits.value.join('');
  void focusDigit(target);
}

function onBeforeInput(index: number, event: Event): void {
  if (props.disabled || (event as InputEvent).inputType !== 'deleteContentBackward') return;
  // 部分软键盘的 keydown 不提供 Backspace，使用编辑事件处理同一删除规则。
  event.preventDefault();
  deleteDigit(index);
}

function onKeydown(index: number, event: KeyboardEvent): void {
  if (props.disabled) return;
  if (event.key === 'Backspace') {
    event.preventDefault();
    deleteDigit(index);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    void focusDigit(Math.max(0, Math.min(5, index + (event.key === 'ArrowLeft' ? -1 : 1))));
  }
}
</script>

<template>
  <div class="auth-code-grid" dir="ltr">
    <input
      v-for="(_, index) in digits"
      :key="index"
      ref="inputs"
      :value="digits[index]"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      maxlength="6"
      :autocomplete="index === 0 ? 'one-time-code' : 'off'"
      autocapitalize="off"
      :spellcheck="false"
      class="auth-code-input"
      :disabled="props.disabled"
      :aria-invalid="props.invalid"
      :aria-label="props.t('auth.codeDigit', { position: index + 1 })"
      :aria-describedby="props.describedBy"
      @focus="($event.target as HTMLInputElement).select()"
      @beforeinput="onBeforeInput(index, $event)"
      @input="onInput(index, $event)"
      @paste="onPaste(index, $event)"
      @keydown="onKeydown(index, $event)"
    />
  </div>
</template>

<style scoped>
.auth-code-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.5rem;
}

.auth-code-input {
  width: 100%;
  min-width: 0;
  height: 3.5rem;
  border: 1px solid transparent;
  border-radius: 0.75rem;
  outline: none;
  background: var(--meowv-os-input-bg);
  color: var(--text);
  text-align: center;
  font-size: 1.5rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  caret-color: var(--meowv-os-accent);
  transition: background-color 150ms;
}

.auth-code-input:focus {
  border-color: transparent;
  background: var(--meowv-os-focus);
}

.auth-code-input[aria-invalid='true'] {
  background: var(--meowv-os-danger-bg);
}

.auth-code-input:disabled {
  opacity: 0.6;
}
</style>

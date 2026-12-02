<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { useAuthStore } from '../stores/auth';
import { useEmailCode } from './useEmailCode';

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string;
}>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuthStore();
const email = ref('');
const digits = ref<string[]>(Array(6).fill(''));
const inputs = ref<HTMLInputElement[]>([]);
const verifying = ref(false);
const verificationFailed = ref(false);
let disposed = false;
const { challengeId, code, wait, seconds, canVerify, send } = useEmailCode(() =>
  auth.requestCode(email.value),
);
const inputDisabled = computed(() => auth.busy || verifying.value || seconds.value === 0);
const status = computed(() => verifying.value ? props.t('auth.verifying') : seconds.value ? props.t('auth.codeHint') : '');
const inputToastKey = 'auth-input';

async function focusDigit(index: number): Promise<void> {
  await nextTick();
  if (disposed || inputDisabled.value) return;
  const input = inputs.value[index];
  input?.focus();
  input?.select();
}

watch(challengeId, () => {
  dismissToastKey(inputToastKey);
  digits.value = Array(6).fill('');
  verificationFailed.value = false;
  void focusDigit(0);
});

watch(seconds, (remaining, previous) => {
  if (challengeId.value && remaining === 0 && previous > 0) {
    showToast(props.t('auth.codeExpired'), { kind: 'warning', key: inputToastKey });
  }
});

async function verify(): Promise<void> {
  if (!canVerify.value || auth.busy || verifying.value) return;
  verifying.value = true;
  const success = await auth.signIn(challengeId.value, code.value);
  if (disposed) return;
  verifying.value = false;
  if (success) {
    emit('close');
    return;
  }
  digits.value = Array(6).fill('');
  code.value = '';
  verificationFailed.value = true;
  if (!auth.lastError) showToast(props.t('auth.codeRetry'), { kind: 'warning', key: inputToastKey });
  void focusDigit(0);
}

function fillDigits(index: number, text: string): void {
  if (inputDisabled.value) return;
  const numbers = text.replace(/[^0-9]/g, '');
  if (!numbers) return;
  // 系统自动填充和完整验证码粘贴均从第一格开始。
  const start = numbers.length >= 6 ? 0 : index;
  const incoming = numbers.slice(0, 6 - start).split('');
  digits.value.splice(start, incoming.length, ...incoming);
  code.value = digits.value.join('');
  verificationFailed.value = false;
  void focusDigit(Math.min(start + incoming.length, 5));
  void verify();
}

function onInput(index: number, event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!inputDisabled.value && input.value === '') {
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
  verificationFailed.value = false;
  void focusDigit(target);
}

function onBeforeInput(index: number, event: Event): void {
  if (inputDisabled.value || (event as InputEvent).inputType !== 'deleteContentBackward') return;
  // 部分软键盘的 keydown 不提供 Backspace，使用编辑事件处理同一删除规则。
  event.preventDefault();
  deleteDigit(index);
}

function onKeydown(index: number, event: KeyboardEvent): void {
  if (inputDisabled.value) return;
  if (event.key === 'Backspace') {
    event.preventDefault();
    deleteDigit(index);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    void focusDigit(Math.max(0, Math.min(5, index + (event.key === 'ArrowLeft' ? -1 : 1))));
  }
}

async function submit(): Promise<void> {
  if (!challengeId.value) await send();
  else await verify();
}

function reportInvalidEmail(event: Event): void {
  (event.currentTarget as HTMLInputElement).focus();
  showToast(props.t('auth.emailInvalid'), { kind: 'warning', key: inputToastKey });
}

onBeforeUnmount(() => {
  disposed = true;
  dismissToastKey(inputToastKey);
});
</script>

<template>
  <form class="auth-form" :aria-busy="auth.busy || verifying" @submit.prevent="submit">
    <label v-if="!challengeId" class="flex flex-col gap-2 text-sm font-medium text-white/80">
      {{ props.t('auth.email') }}
      <input
        v-model="email"
        type="email"
        autocomplete="email"
        class="studio-input"
        required
        :disabled="auth.busy"
        @input="dismissToastKey(inputToastKey)"
        @invalid.prevent="reportInvalidEmail"
      />
    </label>
    <template v-else>
      <div class="min-w-0">
        <p class="text-xs text-white/50">{{ props.t('auth.codeSentTo') }}</p>
        <p class="mt-2 break-all text-sm font-medium text-white/90">{{ email }}</p>
      </div>
      <div class="auth-verification">
        <div role="group" :aria-label="props.t('auth.code')" aria-describedby="auth-code-status">
          <p class="mb-3 text-sm font-medium text-white/80">{{ props.t('auth.code') }}</p>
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
              :disabled="inputDisabled"
              :aria-invalid="verificationFailed"
              :aria-label="props.t('auth.codeDigit', { position: index + 1 })"
              aria-describedby="auth-code-status"
              @focus="($event.target as HTMLInputElement).select()"
              @beforeinput="onBeforeInput(index, $event)"
              @input="onInput(index, $event)"
              @paste="onPaste(index, $event)"
              @keydown="onKeydown(index, $event)"
            />
          </div>
        </div>
        <p
          id="auth-code-status"
          class="auth-code-status"
          role="status"
        >
          {{ status }}
        </p>
        <div class="auth-resend-row">
          <button
            type="button"
            class="auth-resend"
            :disabled="auth.busy || verifying || wait > 0"
            @click="send"
          >
            {{
              props.t(
                auth.busy && !verifying
                  ? 'auth.sendingCode'
                  : wait
                    ? 'auth.resendIn'
                    : 'auth.resendCode',
                { seconds: wait },
              )
            }}
          </button>
        </div>
      </div>
    </template>
    <button v-if="!challengeId" type="submit" class="studio-primary-button" :disabled="auth.busy">
      {{ props.t(auth.busy ? 'auth.sendingCode' : 'auth.sendCode') }}
    </button>
  </form>
</template>

<style scoped>
.auth-form {
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  gap: 1.5rem;
  padding: 1.5rem;
}

.auth-form > * {
  flex-shrink: 0;
}

.auth-verification {
  min-width: 0;
}

.auth-code-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.5rem;
}

.auth-code-input {
  width: 100%;
  min-width: 0;
  height: 3.5rem;
  border: 1px solid rgb(255 255 255 / 16%);
  border-radius: 0.75rem;
  outline: none;
  background: rgb(0 0 0 / 20%);
  color: white;
  text-align: center;
  font-size: 1.5rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  caret-color: #72d565;
  transition:
    border-color 150ms,
    box-shadow 150ms;
}

.auth-code-input:focus {
  border-color: #72d565;
  box-shadow: 0 0 0 3px rgb(114 213 101 / 12%);
}

.auth-code-input:disabled {
  opacity: 0.6;
}

.auth-code-status {
  min-height: 2.75rem;
  padding-top: 0.75rem;
  color: rgb(255 255 255 / 60%);
  font-size: 0.75rem;
  line-height: 1.5;
}

.auth-resend-row {
  display: flex;
  justify-content: center;
  margin-top: 0.5rem;
}

.auth-resend {
  min-height: 2.75rem;
  border-radius: 0.5rem;
  padding: 0 0.5rem;
  color: #72d565;
  font-size: 0.8125rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  transition: color 150ms;
}

.auth-resend:hover:enabled {
  color: #9ee794;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.auth-resend:disabled {
  color: rgb(255 255 255 / 45%);
  cursor: default;
}

.auth-resend:focus-visible {
  outline: 2px solid #72d565;
  outline-offset: 2px;
}
</style>

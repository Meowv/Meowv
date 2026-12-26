<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, watchEffect } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import VerificationCodeInput from '@/shared/ui/VerificationCodeInput.vue';
import { useAuthStore } from '../stores/auth';
import { authTitleAction } from './authTitleAction';
import { useEmailCode } from './useEmailCode';

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string;
}>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuthStore();
const email = ref('');
const emailInvalid = ref(false);
function editEmail() {
  if (wait.value || verifying.value || auth.busy) return;
  reset();
  void nextTick(() => emailInput.value?.focus());
}
const emailInput = ref<HTMLInputElement | null>(null);
const codeInputVersion = ref(0);
const verifying = ref(false);
const verificationFailed = ref(false);
let disposed = false;
const { challengeId, code, wait, seconds, canVerify, send, reset } = useEmailCode(() =>
  auth.requestCode(email.value),
);
const inputDisabled = computed(() => auth.busy || verifying.value || seconds.value === 0);
const status = computed(() => {
  if (verifying.value) return props.t('auth.verifying');
  if (seconds.value && verificationFailed.value) return props.t('auth.codeRetry');
  return seconds.value ? props.t('auth.codeHint') : props.t('auth.codeExpired');
});
const remainingTime = computed(
  () => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`,
);
const inputToastKey = 'auth-input';
const titleAction = authTitleAction();
const submitAction = (): void => void submit();
titleAction.submit = submitAction;

watchEffect(() => {
  titleAction.busy = auth.busy || verifying.value;
  titleAction.label = props.t(challengeId.value ? 'auth.verify' : 'auth.sendCode');
  titleAction.canSubmit = !auth.busy && !verifying.value && (!challengeId.value || canVerify.value);
});

watch(challengeId, () => {
  dismissToastKey(inputToastKey);
  codeInputVersion.value++;
  verificationFailed.value = false;
});

watch(seconds, (remaining, previous) => {
  // 已提交的验证码由服务端判定，避免请求仍在途中时提前提示过期。
  if (challengeId.value && remaining === 0 && previous > 0 && !verifying.value && !auth.busy) {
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
  codeInputVersion.value++;
  code.value = '';
  verificationFailed.value = true;
  if (!auth.lastError) {
    showToast(props.t(seconds.value ? 'auth.codeRetry' : 'auth.codeExpired'), {
      kind: 'warning',
      key: inputToastKey,
    });
  }
}

async function submit(): Promise<void> {
  if (challengeId.value) {
    await verify();
    return;
  }
  const input = emailInput.value;
  if (input && !input.checkValidity()) {
    reportInvalidEmail();
    return;
  }
  await send();
}

function reportInvalidEmail(event?: Event): void {
  const input =
    emailInput.value ??
    (event?.currentTarget instanceof HTMLInputElement ? event.currentTarget : null);
  emailInvalid.value = true;
  input?.focus();
  showToast(props.t('auth.emailInvalid'), { kind: 'warning', key: inputToastKey });
}

onBeforeUnmount(() => {
  disposed = true;
  dismissToastKey(inputToastKey);
  if (titleAction.submit === submitAction) {
    titleAction.submit = () => {};
    titleAction.canSubmit = false;
    titleAction.busy = false;
    titleAction.label = '';
  }
});
</script>

<template>
  <form class="auth-form" :aria-busy="auth.busy || verifying" @submit.prevent="submit">
    <template v-if="!challengeId">
      <label class="flex flex-col gap-2 text-sm font-medium text-[var(--text-secondary)]">
        {{ props.t('auth.email') }}
        <input
          ref="emailInput"
          v-model="email"
          type="email"
          autocomplete="email"
          class="meowv-os-input"
          required
          :disabled="auth.busy"
          :aria-invalid="emailInvalid"
          :aria-describedby="emailInvalid ? 'auth-email-hint' : undefined"
          @input="
            emailInvalid = false;
            dismissToastKey(inputToastKey);
          "
          @invalid.prevent="reportInvalidEmail"
        />
      </label>
      <p id="auth-email-hint" role="status" v-if="emailInvalid">
        {{ props.t('auth.emailInvalid') }}
      </p>
    </template>
    <template v-else>
      <div class="min-w-0">
        <p class="text-xs text-[var(--text-muted)]">{{ props.t('auth.codeSentTo') }}</p>
        <p class="mt-2 break-all text-sm font-medium text-[var(--text)]">{{ email }}</p>
      </div>
      <div class="auth-verification">
        <div role="group" :aria-label="props.t('auth.code')" aria-describedby="auth-code-status">
          <p class="mb-3 text-sm font-medium text-[var(--text-secondary)]">
            {{ props.t('auth.code') }}
          </p>
          <VerificationCodeInput
            :key="codeInputVersion"
            v-model="code"
            :t="props.t"
            :disabled="inputDisabled"
            :invalid="verificationFailed"
            described-by="auth-code-status"
            @complete="verify"
            @update:model-value="verificationFailed = false"
          />
        </div>
        <div class="auth-code-status">
          <p id="auth-code-status" role="status">{{ status }}</p>
          <p v-if="seconds > 0 && !verifying" role="timer" class="tabular-nums">
            {{ props.t('auth.expiresIn', { time: remainingTime }) }}
          </p>
        </div>
        <div class="auth-resend-row">
          <button
            type="button"
            class="auth-edit-email"
            :disabled="auth.busy || verifying || wait > 0"
            @click="editEmail"
          >
            {{ props.t('auth.editEmail') }}
          </button>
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

.auth-code-status {
  min-height: 2.75rem;
  padding-top: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.75rem;
  line-height: 1.5;
}

.auth-resend-row {
  display: flex;
  justify-content: center;
  margin-top: 0.5rem;
}

.auth-edit-email,
.auth-resend {
  min-height: 2.75rem;
  border-radius: 0.5rem;
  padding: 0 0.5rem;
  color: var(--meowv-os-accent);
  font-size: 0.8125rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  transition: color 150ms;
}

.auth-resend:hover:enabled {
  color: var(--meowv-os-accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.auth-edit-email:disabled,
.auth-resend:disabled {
  color: var(--text-muted);
  cursor: default;
}
</style>

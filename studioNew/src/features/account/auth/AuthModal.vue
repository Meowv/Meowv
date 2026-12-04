<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import VerificationCodeInput from '@/shared/ui/VerificationCodeInput.vue';
import { useAuthStore } from '../stores/auth';
import { useEmailCode } from './useEmailCode';

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string;
}>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuthStore();
const email = ref('');
const codeInputVersion = ref(0);
const verifying = ref(false);
const verificationFailed = ref(false);
let disposed = false;
const { challengeId, code, wait, seconds, canVerify, send } = useEmailCode(() =>
  auth.requestCode(email.value),
);
const inputDisabled = computed(() => auth.busy || verifying.value || seconds.value === 0);
const status = computed(() => verifying.value ? props.t('auth.verifying') : seconds.value ? props.t('auth.codeHint') : '');
const inputToastKey = 'auth-input';

watch(challengeId, () => {
  dismissToastKey(inputToastKey);
  codeInputVersion.value++;
  verificationFailed.value = false;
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
  codeInputVersion.value++;
  code.value = '';
  verificationFailed.value = true;
  if (!auth.lastError) showToast(props.t('auth.codeRetry'), { kind: 'warning', key: inputToastKey });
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
    <label v-if="!challengeId" class="flex flex-col gap-2 text-sm font-medium text-[var(--text-secondary)]">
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
        <p class="text-xs text-[var(--text-muted)]">{{ props.t('auth.codeSentTo') }}</p>
        <p class="mt-2 break-all text-sm font-medium text-[var(--text)]">{{ email }}</p>
      </div>
      <div class="auth-verification">
        <div role="group" :aria-label="props.t('auth.code')" aria-describedby="auth-code-status">
          <p class="mb-3 text-sm font-medium text-[var(--text-secondary)]">{{ props.t('auth.code') }}</p>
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

.auth-resend {
  min-height: 2.75rem;
  border-radius: 0.5rem;
  padding: 0 0.5rem;
  color: var(--studio-accent);
  font-size: 0.8125rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  transition: color 150ms;
}

.auth-resend:hover:enabled {
  color: var(--studio-accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.auth-resend:disabled {
  color: var(--text-muted);
  cursor: default;
}

.auth-resend:focus-visible {
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>

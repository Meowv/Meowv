import { computed, onBeforeUnmount, ref } from 'vue';
import type { EmailChallenge } from '@/core/api/types';

export function useEmailCode(request: () => Promise<EmailChallenge | null>) {
  const challengeId = ref('');
  const code = ref('');
  const wait = ref(0);
  const seconds = ref(0);
  let generation = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const canVerify = computed(
    () => Boolean(challengeId.value) && seconds.value > 0 && /^[0-9]{6}$/.test(code.value),
  );

  function reset(): void {
    generation++;
    clearInterval(timer);
    challengeId.value = '';
    code.value = '';
    wait.value = seconds.value = 0;
  }

  async function send(): Promise<void> {
    if (wait.value > 0) return;
    const ticket = generation;
    const challenge = await request();
    if (!challenge || ticket !== generation) return;
    reset();
    challengeId.value = challenge.challengeId;
    const received = Date.now();
    const tick = () => {
      const elapsed = Math.floor((Date.now() - received) / 1000);
      wait.value = Math.max(0, challenge.resendAfter - elapsed);
      seconds.value = Math.max(0, challenge.expiresIn - elapsed);
      if (wait.value === 0 && seconds.value === 0) clearInterval(timer);
    };
    timer = setInterval(tick, 1000);
    tick();
  }

  onBeforeUnmount(reset);
  return { challengeId, code, wait, seconds, canVerify, send, reset };
}

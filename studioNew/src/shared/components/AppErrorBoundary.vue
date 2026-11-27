<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue'
import { readableError } from '@/core/shared/errors'

const message = ref('')

onErrorCaptured((error) => {
  message.value = readableError(error)
  return false
})

const reload = () => window.location.reload()
</script>

<template>
  <section v-if="message" class="app-error" role="alert">
    <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <path d="M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </svg>
    <div>
      <p class="eyebrow">WORKSPACE INTERRUPTED</p>
      <h1>当前工具没有完成加载。</h1>
      <p>{{ message }}</p>
      <button class="button button--secondary" type="button" @click="reload">重新加载</button>
    </div>
  </section>
  <slot v-else />
</template>

<style scoped>
.app-error {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  margin: 2rem auto;
  max-width: 40rem;
  padding: 1.5rem;
  border: 1px solid var(--border, #2a2f3a);
  border-radius: 0.75rem;
  background: var(--surface, #1b202b);
  color: var(--text, #f4f6fb);
}

.eyebrow {
  color: var(--text-muted, #aab1c0);
  font-size: 0.7rem;
  letter-spacing: 0.12em;
}

h1 {
  margin: 0.25rem 0 0.5rem;
  font-size: 1.15rem;
}

.button--secondary {
  border: 1px solid var(--border, #2a2f3a);
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0.4rem 0.8rem;
}
</style>

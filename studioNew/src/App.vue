<script setup lang="ts">
import { RouterView } from 'vue-router'
import AppErrorBoundary from '@/shared/components/AppErrorBoundary.vue'
import StudioShell from '@/layouts/StudioShell.vue'
import { routeLoading } from '@/core/shared/route-state'
</script>

<template>
  <StudioShell>
    <AppErrorBoundary>
      <section v-if="routeLoading" class="route-loading" aria-live="polite">
        <span aria-hidden="true"></span>
        <p>正在准备页面…</p>
      </section>
      <RouterView v-else />
    </AppErrorBoundary>
  </StudioShell>
</template>

<style scoped>
.route-loading {
  display: grid;
  place-content: center;
  gap: 0.75rem;
  min-height: 40vh;
  color: var(--text-muted, #aab1c0);
}

.route-loading span {
  width: 1.5rem;
  height: 1.5rem;
  margin: 0 auto;
  border: 2px solid var(--border, #2a2f3a);
  border-top-color: var(--accent, #6ea8fe);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

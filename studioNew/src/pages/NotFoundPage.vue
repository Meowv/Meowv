<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useSettingsStore } from '@/features/desktop/stores/settings'

const { t } = useSettingsStore()
</script>

<template>
  <section class="not-found">
    <h1>404</h1>
    <p>{{ t('page.missing') }}</p>
    <RouterLink to="/">{{ t('page.home') }}</RouterLink>
  </section>
</template>

<style scoped>
.not-found {
  display: grid;
  place-content: center;
  gap: 0.5rem;
  min-height: 50vh;
  text-align: center;
  color: var(--text, #f4f6fb);
}

.not-found a {
  color: var(--accent, #6ea8fe);
}
</style>

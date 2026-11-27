<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { visibleNavigation } from '@/app/registry'
import { useSettingsStore } from '@/features/desktop/stores/settings'

const navigation = visibleNavigation()
const { t } = useSettingsStore()
</script>

<template>
  <section class="home">
    <h1>Meowv Studio</h1>
    <p>{{ t('page.chooseFeature') }}</p>
    <ul v-if="navigation.length" class="home__links">
      <li v-for="feature in navigation" :key="feature.id">
        <RouterLink :to="feature.path ?? '/'">{{ t(feature.nav.labelKey) }}</RouterLink>
      </li>
    </ul>
    <p v-else class="home__hint">{{ t('page.noFeatures') }}</p>
  </section>
</template>

<style scoped>
.home {
  margin: 3rem auto;
  max-width: 40rem;
  padding: 0 1.25rem;
  color: var(--text, #f4f6fb);
}

.home__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  list-style: none;
  padding: 0;
}

.home__links a {
  color: var(--accent, #6ea8fe);
}

.home__hint {
  color: var(--text-muted, #aab1c0);
}
</style>

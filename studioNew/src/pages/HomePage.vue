<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { visibleNavigation } from '@/app/registry'

const navigation = visibleNavigation()
</script>

<template>
  <section class="home">
    <h1>Meowv Studio</h1>
    <p>纯 Web 工作台骨架已就绪。选择一个功能开始：</p>
    <ul v-if="navigation.length" class="home__links">
      <li v-for="feature in navigation" :key="feature.id">
        <RouterLink :to="feature.path ?? '/'">{{ feature.nav.label }}</RouterLink>
      </li>
    </ul>
    <p v-else class="home__hint">功能应用尚未注册。</p>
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

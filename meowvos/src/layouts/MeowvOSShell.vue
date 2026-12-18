<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router';
import { visibleNavigation } from '@/app/registry';
import { usePreferencesStore } from '@/features/preferences';
import { UiIcon } from '@/shared/icons';

/** 通用外壳：导航由注册表元数据生成，绝不从当前路由推导。 */
const navigation = visibleNavigation();
const { t } = usePreferencesStore();
const route = useRoute();
</script>

<template>
  <div class="shell">
    <header v-if="route.meta.navigation !== false" class="shell__header">
      <RouterLink class="shell__brand" to="/">MeowvOS</RouterLink>
      <nav class="shell__nav" :aria-label="t('nav.main')">
        <RouterLink
          v-for="feature in navigation"
          :key="feature.id"
          class="shell__link"
          :to="feature.path ?? '/'"
        >
          <span class="shell__icon" aria-hidden="true"
            ><UiIcon :name="feature.nav.icon" :size="20"
          /></span>
          <span>{{ t(feature.nav.labelKey) }}</span>
        </RouterLink>
      </nav>
    </header>
    <main class="shell__main">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  height: 100dvh;
  min-height: 100dvh;
  flex-direction: column;
  overflow: hidden;
}

.shell__header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--border, #2a2f3a);
  padding: 0.5rem 1rem;
}

.shell__brand {
  color: var(--text, #f4f6fb);
  font-weight: 700;
  text-decoration: none;
}

.shell__nav {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.shell__link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  border-radius: 0.5rem;
  color: var(--text-muted, #bcc1cd);
  padding: 0.35rem 0.7rem;
  text-decoration: none;
}

.shell__link:hover,
.shell__link.router-link-active {
  background: var(--surface, #1b202b);
  color: var(--text, #f4f6fb);
}

.shell__icon {
  font-size: 0.9rem;
}

.shell__main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
</style>

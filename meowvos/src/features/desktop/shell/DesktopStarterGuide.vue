<script setup lang="ts">
import type { Translate } from '@/i18n';

defineProps<{ t: Translate }>();
defineEmits<{ openApps: []; openWhiteboard: []; openWidgets: []; dismiss: [] }>();
</script>

<template>
  <aside
    class="desktop-starter-guide meowv-os-glass-surface"
    aria-labelledby="desktop-starter-guide-title"
    data-desktop-starter-guide
    data-ignore-space-lock
    @click.stop
    @contextmenu.stop
    @wheel.stop
  >
    <header class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="desktop-starter-guide-title" class="text-sm font-semibold">
        {{ t('desktop.starter.title') }}
      </h2>
      <button type="button" class="meowv-os-secondary-button" @click="$emit('dismiss')">
        {{ t('desktop.starter.dismiss') }}
      </button>
    </header>
    <p>{{ t('desktop.starter.intro') }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="meowv-os-primary-button" @click="$emit('openApps')">
        {{ t('desktop.starter.apps') }}
      </button>
      <button type="button" class="meowv-os-secondary-button" @click="$emit('openWhiteboard')">
        {{ t('desktop.starter.whiteboard') }}
      </button>
    </div>
    <p>{{ t('desktop.starter.widgetHint') }}</p>
    <button
      type="button"
      class="meowv-os-secondary-button self-start"
      @click="$emit('openWidgets')"
    >
      {{ t('desktop.starter.widgets') }}
    </button>
  </aside>
</template>

<style scoped>
.desktop-starter-guide {
  position: absolute;
  z-index: 30;
  inset-inline-start: 0.75rem;
  bottom: calc(var(--desktop-bottom-inset) + 2.25rem);
  inline-size: min(22rem, calc(100% - 1.5rem));
  max-block-size: max(
    0px,
    calc(100% - var(--desktop-top-inset) - var(--desktop-bottom-inset) - 2.5rem)
  );
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.75rem;
  border-radius: var(--radius-widget);
  color: var(--text);
  font-size: 0.8125rem;
  line-height: 1.5;
}

.desktop-starter-guide > * {
  flex-shrink: 0;
}
</style>

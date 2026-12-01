<script setup lang="ts">
import { inject, onMounted, ref, watch } from 'vue'
import { studioApi } from '@/core/api'
import { RouterView, useRoute } from 'vue-router'
import AppErrorBoundary from '@/shared/components/AppErrorBoundary.vue'
import StudioShell from '@/layouts/StudioShell.vue'
import { routeLoading } from '@/core/shared/route-state'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { useSettingsStore } from '@/features/desktop'
import { LOCALE_META } from '@/features/desktop/i18n/messages'
import { SyncConflictModal, useSyncStore } from '@/features/layout-sync'

const route = useRoute()
const boot = inject(BOOT_RESULT_KEY)
const settings = useSettingsStore()
const sync = useSyncStore()
const healthFailed = ref(false)
const checkingHealth = ref(false)

async function checkHealth(): Promise<void> {
  checkingHealth.value = true
  try {
    healthFailed.value = (await studioApi.health()).status !== 'healthy'
  } catch {
    healthFailed.value = true
  } finally {
    checkingHealth.value = false
  }
}

watch(
  () => [settings.language, route.fullPath],
  () => {
    document.documentElement.lang = LOCALE_META[settings.language].htmlLang
    const key = route.meta.titleKey
    const title = typeof key === 'string' ? settings.t(key) : route.meta.title
    document.title = title ? `${title} · Meowv Studio` : 'Meowv Studio'
  },
  { immediate: true },
)

onMounted(() => void checkHealth())
</script>

<template>
  <StudioShell>
    <p v-if="healthFailed" class="service-status" role="status">
      {{ settings.t('boot.unavailable') }}
      <button type="button" :disabled="checkingHealth" @click="checkHealth">{{ settings.t('common.retry') }}</button>
    </p>
    <p v-if="boot?.storageError.value" class="service-status" role="status">
      {{ settings.t('boot.storageWarning') }}
    </p>
    <p v-if="sync.status === 'error'" class="service-status" role="status">
      {{ settings.t('sync.error') }}
      <button type="button" @click="sync.pull">{{ settings.t('common.retry') }}</button>
    </p>
    <div class="route-content" :data-shell="route.meta.shell ?? 'scroll'">
      <AppErrorBoundary>
        <section v-if="routeLoading || (boot && !boot.scopeReady.value)" class="route-loading" aria-live="polite">
          <span aria-hidden="true"></span>
          <p>{{ settings.t('boot.loadingPage') }}</p>
        </section>
        <RouterView v-else :key="boot?.scopeKey.value" />
      </AppErrorBoundary>
    </div>
    <SyncConflictModal
      v-if="sync.conflict"
      :conflict="sync.conflict"
      :busy="sync.resolving"
      :error="sync.error"
      :t="settings.t"
      @resolve="(strategy) => void sync.resolve(strategy)"
    />
  </StudioShell>
</template>

<style scoped>
.service-status {
  margin: 0;
  padding: 0.45rem 1rem;
  font-size: 0.875rem;
  color: var(--text-muted, #aab1c0);
}

.service-status button {
  margin-inline-start: 0.5rem;
  text-decoration: underline;
}

.route-content {
  flex: 1;
  min-height: 0;
}

.route-content[data-shell='scroll'] {
  overflow-y: auto;
}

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

<script setup lang="ts">
import { defaultT, LOCALE_META } from '@/i18n';
import { inject, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { meowvOSApi } from '@/core/api';
import { RouterView, useRoute } from 'vue-router';
import AppErrorBoundary from '@/shared/ui/AppErrorBoundary.vue';
import GlobalToast from '@/shared/ui/GlobalToast.vue';
import MeowvOSShell from '@/layouts/MeowvOSShell.vue';
import { routeLoading } from '@/core/shared/route-state';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { THEME_COLORS, usePreferencesStore, applyTypography } from '@/features/preferences';
import { useAuthStore } from '@/features/account';
import { SyncConflictModal, useSyncStore } from '@/features/layout-sync';
import { ITEM_DISSOLVE, useItemDissolve } from '@/shared/composables/useItemDissolve';
import { overlaysLocked, dismissToastKey, showToast } from '@/shared/composables/useToast';

const preferenceLater = ref(false);
function preferenceSummary(key: string, value: unknown) {
  if (value == null) return defaultT('sync.notSet');
  if (typeof value === 'boolean') return value ? defaultT('sync.on') : defaultT('sync.off');
  if (typeof value === 'object' || key === 'displayName') return defaultT('sync.set');
  return String(value);
}
const APP_TITLE = 'MeowvOS';

const dissolveLayer = ref<HTMLElement | null>(null);
provide(ITEM_DISSOLVE, useItemDissolve(dissolveLayer));
const globalOverlays = document.getElementById('meowv-os-global-overlays') ?? 'body';

const route = useRoute();
const boot = inject(BOOT_RESULT_KEY);
const settings = usePreferencesStore();
const sync = useSyncStore();
const auth = useAuthStore();
watch(
  () => settings.preferenceConflict,
  () => {
    preferenceLater.value = false;
  },
);
const healthFailed = ref(false);

watch(
  () => settings.themeColor,
  (theme) => {
    document.documentElement.style.setProperty('--accent', THEME_COLORS[theme]);
  },
  { immediate: true, flush: 'sync' },
);

watch(
  () => settings.appearance,
  (appearance) => {
    document.documentElement.dataset.meowvOsAppearance = appearance;
  },
  { immediate: true, flush: 'sync' },
);

watch(
  [() => boot?.scopeReady.value ?? true, () => settings.uiTextSize, () => settings.uiFont],
  ([ready, size, font]) => applyTypography(ready ? size : 'default', ready ? font : 'system'),
  { immediate: true, flush: 'sync' },
);
onBeforeUnmount(() => applyTypography('default', 'system'));

function reportHealthFailure(): void {
  showToast(settings.t('boot.unavailable'), {
    kind: 'error',
    key: 'health',
    action: { label: settings.t('common.retry'), run: () => void checkHealth() },
  });
}

function reportSyncFailure(): void {
  showToast(settings.t('sync.error'), {
    kind: 'error',
    key: 'sync',
    action: {
      label: settings.t('common.retry'),
      // 状态未变化时 watch 不会重跑，这里补一次提示，保证重试也有反馈。
      run: () =>
        void Promise.all([sync.pull(), settings.pullRemote()]).then(() => {
          if (sync.status === 'error' || settings.preferenceError) reportSyncFailure();
        }),
    },
  });
}

async function deferLayoutConflict(): Promise<void> {
  const generation = auth.sessionGeneration;
  const result = sync.defer();
  void nextTick(() => {
    if (sync.deferred && generation === auth.sessionGeneration) {
      document
        .querySelector<HTMLButtonElement>('[data-layout-conflict-reopen]')
        ?.focus({ preventScroll: true });
    }
  });
  const saved = await result;
  if (
    (!saved || boot?.storageError.value) &&
    sync.deferred &&
    generation === auth.sessionGeneration
  ) {
    showToast(settings.t('sync.deferNotSaved'), { kind: 'warning', key: 'sync-defer-storage' });
  }
}

async function checkHealth(): Promise<void> {
  try {
    const failed = (await meowvOSApi.health()).status !== 'healthy';
    healthFailed.value = failed;
    if (failed) reportHealthFailure();
  } catch {
    healthFailed.value = true;
    reportHealthFailure();
  }
}

watch(
  () => [settings.language, route.fullPath],
  () => {
    document.documentElement.lang = LOCALE_META[settings.language].htmlLang;
    const key = route.meta.titleKey;
    const title = typeof key === 'string' ? settings.t(key) : route.meta.title;
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  },
  { immediate: true },
);

// 持续状态用固定 key 复用同一条提示；恢复后立即撤掉，避免留下过期提示。
watch(healthFailed, (failed) => {
  if (!failed) {
    dismissToastKey('health');
    return;
  }
  reportHealthFailure();
});

watch(
  () => Boolean(boot?.storageError.value),
  (failed) => {
    if (failed) showToast(settings.t('boot.storageWarning'), { kind: 'warning', key: 'storage' });
    else dismissToastKey('storage');
  },
  { immediate: true },
);

// 账号操作的失败文案统一由 auth store 提供，避免每个弹窗各显示一份。
watch(
  () => auth.lastError,
  (message) => {
    if (message) showToast(message, { kind: 'error', key: 'auth-error' });
    else dismissToastKey('auth-error');
  },
);

watch(
  () => sync.status === 'error' || settings.preferenceError,
  (failed) => {
    if (!failed) {
      dismissToastKey('sync');
      return;
    }
    reportSyncFailure();
  },
  { immediate: true },
);

watch(
  () => (sync.conflict && !sync.deferred ? sync.error : null),
  (message) => {
    if (message) showToast(message, { kind: 'error', key: 'sync-conflict-error' });
    else dismissToastKey('sync-conflict-error');
  },
  { immediate: true },
);

onMounted(() => void checkHealth());
</script>

<template>
  <Teleport to="body">
    <div ref="dissolveLayer" class="meowv-os-particle-layer" aria-hidden="true" />
  </Teleport>
  <MeowvOSShell>
    <div class="route-content" :data-shell="route.meta.shell ?? 'scroll'">
      <AppErrorBoundary>
        <section
          v-if="routeLoading || (boot && !boot.scopeReady.value)"
          class="route-loading"
          aria-live="polite"
        >
          <span aria-hidden="true"></span>
          <p>{{ settings.t('boot.loadingPage') }}</p>
        </section>
        <RouterView v-else :key="boot?.scopeKey.value" />
      </AppErrorBoundary>
    </div>
    <SyncConflictModal
      v-if="!overlaysLocked && sync.dialogOpen && (!boot || boot.scopeReady.value)"
      :conflict="sync.conflict"
      :busy="sync.resolving"
      :reviewing="sync.reviewing"
      :review-failed="sync.reviewFailed"
      :changed-in-other-tab="sync.changedInOtherTab"
      :review-updated="sync.reviewUpdated"
      :t="settings.t"
      @later="deferLayoutConflict"
      @retry="sync.review()"
      @resolve="sync.resolve"
    />
  </MeowvOSShell>
  <div
    v-if="settings.preferenceConflict && !sync.dialogOpen && !overlaysLocked"
    role="region"
    :aria-label="settings.t('sync.reopenPreferences')"
    class="meowv-os-modal-panel fixed bottom-16 right-4 z-[500] max-h-[75vh] overflow-y-auto max-w-[min(24rem,calc(100vw-2rem))] rounded-xl p-4 text-sm text-[var(--text)]"
  >
    <button
      v-if="preferenceLater"
      class="meowv-os-secondary-button"
      @click="preferenceLater = false"
    >
      {{ settings.t('sync.reopenPreferences') }}
    </button>
    <template v-else>
      <p>{{ settings.t('sync.preferenceConflict') }}</p>
      <ul class="max-h-[35vh] overflow-auto">
        <li v-for="row in settings.preferenceDifferences" :key="row.key">
          {{ settings.t('sync.field.' + row.key) }} {{ defaultT('sync.local') }}
          {{ preferenceSummary(row.key, row.local) }} {{ defaultT('sync.cloud') }}
          {{ preferenceSummary(row.key, row.cloud) }}
        </li>
      </ul>
      <button
        type="button"
        class="meowv-os-secondary-button"
        :disabled="settings.resolvingPreferences"
        @click="preferenceLater = true"
      >
        {{ settings.t('sync.later') }}
      </button>
      <div class="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          class="meowv-os-secondary-button"
          :disabled="settings.resolvingPreferences"
          @click="settings.resolvePreferences(false)"
        >
          {{ settings.t('sync.cloudOverwriteLocal') }}
        </button>
        <button
          type="button"
          class="meowv-os-secondary-button"
          :disabled="settings.resolvingPreferences"
          @click="settings.resolvePreferences(true)"
        >
          {{ settings.t('sync.localOverwriteCloud') }}
        </button>
      </div>
    </template>
  </div>
  <GlobalToast
    :target="globalOverlays"
    :region-label="settings.t('common.toastRegion')"
    :close-label="settings.t('common.toastClose')"
  />
</template>

<style scoped>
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
  color: var(--text-muted, #bcc1cd);
}

.route-loading span {
  width: 1.5rem;
  height: 1.5rem;
  margin: 0 auto;
  border: 2px solid var(--border, #2a2f3a);
  border-top-color: var(--meowv-os-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

<script setup lang="ts">
import { version } from '../../../package.json';
import { computed, onMounted, ref } from 'vue';
import { usePreferencesStore } from '@/features/preferences';
import { MeowvLogo } from '@/shared/icons';
import type { Translate } from '@/i18n';
import {
  detectEnvironment,
  formatBytes,
  formatScreenSize,
  readStorageUsage,
  type UserAgentDataLike,
} from './systemEnvironment';

interface AboutRow {
  label: string;
  value: string;
  /** 需要解释来源或含义时，作为轻量提示挂在值上。 */
  hint?: string;
}

const props = defineProps<{ t: Translate }>();
const settings = usePreferencesStore();

const year = new Date().getFullYear();
const environment = detectEnvironment({
  userAgent: navigator.userAgent,
  userAgentData: (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData,
  maxTouchPoints: navigator.maxTouchPoints,
});
const screenSize = formatScreenSize(window.screen.width, window.screen.height);
const storageUsage = ref<number | null>(null);

const rows = computed<AboutRow[]>(() => {
  const unknown = props.t('about.unknown');
  const list: AboutRow[] = [
    { label: props.t('about.os'), value: environment.platform ?? unknown },
    { label: props.t('about.browser'), value: environment.browser ?? unknown },
    { label: props.t('about.browserVersion'), value: environment.browserVersion ?? unknown },
    { label: props.t('about.screen'), value: screenSize, hint: props.t('about.screenHint') },
    { label: props.t('about.language'), value: props.t(`about.locale.${settings.language}`) },
  ];
  // 浏览器不支持或拒绝估算时隐藏该行，不影响其余信息。
  if (storageUsage.value !== null) {
    list.push({
      label: props.t('about.storage'),
      value: formatBytes(storageUsage.value),
      hint: props.t('about.storageHint'),
    });
  }
  return list;
});

onMounted(async () => {
  storageUsage.value = await readStorageUsage();
});
</script>

<template>
  <div class="about-system">
    <header class="about-brand">
      <MeowvLogo class="about-logo" />
      <h1 class="about-name">MeowvOS</h1>
      <p class="about-version">{{ t('about.version', { version }) }}</p>
    </header>

    <dl class="about-specs">
      <div v-for="row in rows" :key="row.label" class="about-spec">
        <dt>{{ row.label }}</dt>
        <dd :title="row.hint">{{ row.value }}</dd>
      </div>
    </dl>

    <footer class="about-footer">
      <p class="about-copyright">{{ t('about.copyright', { year }) }}</p>
    </footer>
  </div>
</template>

<style scoped>
.about-system {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 8px 30px 28px;
  text-align: center;
}

.about-brand {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.about-logo {
  width: 88px;
  height: 88px;
  margin-bottom: 14px;
  color: var(--text);
}

.about-name {
  margin: 0;
  color: var(--text);
  font-size: var(--text-large-title-size);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  line-height: var(--leading-large-title);
}

.about-version {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--text-control-size);
}

.about-specs {
  margin: 0;
}

.about-spec {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 30px;
  font-size: var(--text-control-size);
  line-height: 1.4;
}

.about-spec dt {
  flex: none;
  color: var(--text-muted);
}

.about-spec dd {
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  text-align: end;
}

.about-footer {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.about-copyright {
  margin: 0;
  color: var(--text-subtle);
  font-size: 11.5px;
}

@media (max-width: 480px) {
  .about-system {
    gap: 18px;
    padding: 6px 20px 22px;
  }

  .about-logo {
    width: 72px;
    height: 72px;
  }

  .about-name {
    font-size: var(--text-large-title-size);
  }
}
</style>

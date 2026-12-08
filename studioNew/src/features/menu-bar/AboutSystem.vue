<script setup lang="ts">
import { MeowvLogo } from '@/shared/icons';
import type { Translate } from '@/i18n';

declare const __STUDIO_VERSION__: string;
defineProps<{ t: Translate }>();
const version = __STUDIO_VERSION__;
const screenSize = `${screen.width} × ${screen.height}`;
const ua = navigator.userAgent;
const platform = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
] as const;
const browsers = [
  [/Edg(?:e|A|iOS)?\//, 'Microsoft Edge'],
  [/OPR\/|OPiOS\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Version\/.*Safari\//, 'Safari'],
] as const;
const platformName =
  /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
    ? 'iPadOS'
    : platform.find(([pattern]) => pattern.test(ua))?.[1];
const browserName = browsers.find(([pattern]) => pattern.test(ua))?.[1];
</script>

<template>
  <div class="about-system">
    <MeowvLogo class="about-system-logo" />
    <p class="about-system-brand">Meowv OS</p>
    <p class="about-system-version">{{ t('menuBar.version', { version }) }}</p>
    <dl class="system-popover-details">
      <div v-if="platformName">
        <dt>{{ t('menuBar.platform') }}</dt>
        <dd>{{ platformName }}</dd>
      </div>
      <div v-if="browserName">
        <dt>{{ t('menuBar.browser') }}</dt>
        <dd>{{ browserName }}</dd>
      </div>
      <div>
        <dt>{{ t('menuBar.screen') }}</dt>
        <dd>{{ screenSize }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.about-system {
  padding: 18px 24px 26px;
  text-align: center;
}
.about-system-logo {
  display: block;
  width: 56px;
  height: 56px;
  margin: 0 auto 12px;
}
.about-system-brand {
  font-size: 23px;
  font-weight: 650;
}
.about-system-version {
  margin-bottom: 20px;
  color: var(--text-muted);
  font-size: 13px;
}
</style>

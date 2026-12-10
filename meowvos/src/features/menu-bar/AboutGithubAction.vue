<script setup lang="ts">
import { usePreferencesStore } from '@/features/preferences';
import { UiIcon } from '@/shared/icons';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';

const props = defineProps<{ label: string; url: string }>();
const settings = usePreferencesStore();

/** 左键不带修饰键时走系统的链接打开方式，其余组合交回浏览器。 */
function openLink(event: MouseEvent): void {
  if (!isAllowedLinkUrl(props.url)) return;
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  if (settings.linkOpenMode === 'same-tab') {
    window.location.assign(props.url);
    return;
  }
  window.open(props.url, '_blank', 'noopener,noreferrer');
}
</script>

<template>
  <a
    class="about-github"
    :href="url"
    :aria-label="label"
    :title="label"
    rel="noopener noreferrer"
    :target="settings.linkOpenMode === 'same-tab' ? undefined : '_blank'"
    @click="openLink"
  >
    <UiIcon name="github" :size="16" class="h-4 w-4" />
  </a>
</template>

<style scoped>
.about-github {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--text-secondary);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}

.about-github:hover,
.about-github:focus-visible {
  background: var(--meowv-os-hover);
  color: var(--text);
}
</style>

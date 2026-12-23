<script setup lang="ts">
import type { PhotoInfo } from '@/core/files/preview';
import { computed } from 'vue';
import { defaultT as t } from '@/i18n';

const props = defineProps<{
  name: string;
  size: number;
  mime?: string;
  lastModified?: number;
  width?: number;
  height?: number;
  animated?: boolean;
  encoding?: string;
  photo?: PhotoInfo;
}>();
const formatBytes = new Intl.NumberFormat('zh-CN');
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const modifiedAt = computed(() => {
  if (!props.lastModified || !Number.isFinite(props.lastModified)) return undefined;
  const date = new Date(props.lastModified);
  return Number.isNaN(date.valueOf()) ? undefined : dateFormat.format(date);
});
const declaredMime = computed(() =>
  props.mime &&
  props.mime.length <= 100 &&
  /^[a-z0-9][a-z0-9.+_-]*\/[a-z0-9][a-z0-9.+_-]*$/i.test(props.mime)
    ? props.mime
    : '',
);
</script>

<template>
  <dl class="file-info">
    <dt>{{ t('preview.name') }}</dt>
    <dd>
      <bdi>{{ name }}</bdi>
    </dd>
    <dt>{{ t('preview.size') }}</dt>
    <dd>{{ t('preview.bytes', { size: formatBytes.format(size) }) }}</dd>
    <dt>{{ t('preview.declaredType') }}</dt>
    <dd>
      <bdi>{{ declaredMime || t('preview.typeUnknown') }}</bdi>
    </dd>
    <template v-if="encoding"
      ><dt>{{ t('preview.encoding') }}</dt>
      <dd>{{ encoding.toUpperCase() }}</dd></template
    >
    <template v-if="modifiedAt">
      <dt>{{ t('preview.modified') }}</dt>
      <dd>{{ modifiedAt }}</dd>
    </template>
    <template v-if="width && height">
      <dt>{{ t('preview.dimensions') }}</dt>
      <dd>{{ t('preview.pixels', { width, height }) }}</dd>
    </template>
    <template v-if="animated">
      <dt>{{ t('preview.imageMode') }}</dt>
      <dd>{{ t('preview.firstFrame') }}</dd>
    </template>
    <template v-if="photo">
      <template v-for="(value, key) in photo" :key="key">
        <template v-if="value">
          <dt>{{ t('preview.photo.' + key) }}</dt>
          <dd>
            <bdi>{{
              key === 'aperture' ? 'ƒ/' + value : key === 'focal' ? value + ' mm' : value
            }}</bdi>
          </dd>
        </template>
      </template>
    </template>
  </dl>
</template>

<style scoped>
.file-info {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  user-select: text;
  gap: var(--space-2) var(--space-3);
  margin: 0;
  font-size: var(--text-body-size, 14px);
}
.file-info dt {
  color: var(--text-secondary);
  font-size: 12px;
}
.file-info dd {
  margin: -4px 0 6px;
  overflow-wrap: anywhere;
}
</style>

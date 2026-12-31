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
  imageLimit?: string;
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
    <template v-if="imageLimit">
      <dt>{{ t('preview.imageMode') }}</dt>
      <dd>{{ imageLimit }}</dd>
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
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  user-select: text;
  column-gap: var(--space-4);
  row-gap: 10px;
  margin: 0;
  font-size: var(--text-control-size);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}
.file-info dt {
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
  white-space: nowrap;
}
.file-info dd {
  margin: 0;
  min-width: 0;
  text-align: end;
  overflow-wrap: anywhere;
}
</style>

<script setup lang="ts">
import { activeLocale, intlLocale, defaultT as t } from '@/i18n';
import type { PhotoInfo } from '@/core/files/preview';
import { computed } from 'vue';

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
const formatBytes = computed(() => new Intl.NumberFormat(intlLocale(activeLocale.value)));
const dateFormat = computed(
  () =>
    new Intl.DateTimeFormat(intlLocale(activeLocale.value), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
);
const modifiedAt = computed(() => {
  if (!props.lastModified || !Number.isFinite(props.lastModified)) return undefined;
  const date = new Date(props.lastModified);
  return Number.isNaN(date.valueOf()) ? undefined : dateFormat.value.format(date);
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
    <div class="file-info-row">
      <dt>{{ t('preview.name') }}</dt>
      <dd>
        <bdi>{{ name }}</bdi>
      </dd>
    </div>
    <div class="file-info-row">
      <dt>{{ t('preview.size') }}</dt>
      <dd>{{ t('preview.bytes', { size: formatBytes.format(size) }) }}</dd>
    </div>
    <div class="file-info-row">
      <dt>{{ t('preview.declaredType') }}</dt>
      <dd>
        <bdi>{{ declaredMime || t('preview.typeUnknown') }}</bdi>
      </dd>
    </div>
    <div v-if="encoding" class="file-info-row">
      <dt>{{ t('preview.encoding') }}</dt>
      <dd>{{ encoding.toUpperCase() }}</dd>
    </div>
    <div v-if="modifiedAt" class="file-info-row">
      <dt>{{ t('preview.modified') }}</dt>
      <dd>{{ modifiedAt }}</dd>
    </div>
    <div v-if="width && height" class="file-info-row">
      <dt>{{ t('preview.dimensions') }}</dt>
      <dd>{{ t('preview.pixels', { width, height }) }}</dd>
    </div>
    <div v-if="imageLimit" class="file-info-row">
      <dt>{{ t('preview.imageMode') }}</dt>
      <dd>{{ imageLimit }}</dd>
    </div>
    <template v-if="photo">
      <div v-for="(value, key) in photo" :key="key" v-show="value" class="file-info-row">
        <dt>{{ t('preview.photo.' + key) }}</dt>
        <dd>
          <bdi>{{
            key === 'aperture' ? 'ƒ/' + value : key === 'focal' ? value + ' mm' : value
          }}</bdi>
        </dd>
      </div>
    </template>
  </dl>
</template>

<style scoped>
.file-info {
  display: grid;
  gap: 12px;
  margin: 0;
  font-size: var(--text-control-size);
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  user-select: text;
}
.file-info-row {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.file-info dt {
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
  line-height: 1.35;
}
.file-info dd {
  margin: 0;
  min-width: 0;
  color: var(--text);
  overflow-wrap: anywhere;
}
</style>

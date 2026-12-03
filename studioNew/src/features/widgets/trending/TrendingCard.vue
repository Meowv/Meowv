<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import type { TrendingKind } from './types';
import { getWidgetDefinition } from '../registry';
import TrendingWidget from './TrendingWidget.vue';
import { previewTrending } from './preview';

const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-url': [url: string] }>();
const kind = computed<TrendingKind>(() => {
  const type = props.item.widgetType;
  return type === 'bilibiliHot' || type === 'weiboHot' ? type : 'githubTrending';
});
const meta = computed(() => getWidgetDefinition(kind.value)!.meta);
</script>

<template>
  <TrendingWidget
    :kind="kind"
    :size="size"
    :language="language"
    :config="item.widgetConfig?.widgetType === 'githubTrending' ? item.widgetConfig : undefined"
    :label="t(meta.labelKey)"
    :icon="meta.icon"
    :preview-data="preview ? previewTrending(kind, t) : undefined"
    :t="t"
    @open-source="emit('open-url', $event)"
  />
</template>

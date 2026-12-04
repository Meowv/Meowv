<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { getWidgetDefinition } from '../registry';
import TrendingWidget from './TrendingWidget.vue';
import { previewTrending } from './preview';

defineProps<WidgetCardProps>();
const meta = computed(() => getWidgetDefinition('weiboHot')!.meta);
</script>

<template>
  <TrendingWidget
    :size="size"
    :language="language"
    :label="t(meta.labelKey)"
    :preview-data="preview ? previewTrending(t) : undefined"
    :t="t"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { getWidgetDefinition } from '../registry';
import WeiboHotWidget from './WeiboHotWidget.vue';
import { previewWeiboHot } from './preview';

defineProps<WidgetCardProps>();
const meta = computed(() => getWidgetDefinition('weiboHot')!.meta);
</script>

<template>
  <WeiboHotWidget
    :size="size"
    :language="language"
    :label="t(meta.labelKey)"
    :preview-data="preview ? previewWeiboHot(t) : undefined"
    :t="t"
  />
</template>

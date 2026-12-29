<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Translate } from '@/i18n';
import { WIDGET_SIZE_MAP, type DesktopItem } from '@/domain/desktop';
import {
  WIDGET_TYPES,
  WidgetRenderer,
  getWidgetDefinition,
  createDefaultConfig,
  normalizeWidgetSize,
} from '@/features/widgets';
import DesktopWidgetTile from '../items/DesktopWidgetTile.vue';
defineProps<{ t: Translate }>();
const type = ref<(typeof WIDGET_TYPES)[number]>('clock');
const item = computed<DesktopItem>(() => ({
  id: 'guide-demo-' + type.value,
  title: '',
  type: 'widget',
  widgetType: type.value,
  widgetSize: normalizeWidgetSize(type.value),
  widgetConfig: createDefaultConfig(type.value),
}));
const size = computed(() => WIDGET_SIZE_MAP[item.value.widgetSize!]);
</script>
<template>
  <div class="demo">
    <select v-model="type" :aria-label="t('desktop.widgets')">
      <option v-for="id in WIDGET_TYPES" :key="id" :value="id">
        {{ t(getWidgetDefinition(id)!.meta.labelKey) }}
      </option>
    </select>
    <DesktopWidgetTile
      :key="type"
      :item="item"
      preview
      inert
      :style="{ width: size.cols * 75 + 'px', height: size.rows * 75 + 'px', maxWidth: '100%' }"
    >
      <WidgetRenderer :item="item" language="zh-CN" :t="t" preview />
    </DesktopWidgetTile>
  </div>
</template>
<style scoped>
.demo {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
  justify-content: center;
  padding: 14px;
  border-radius: 18px;
  background: linear-gradient(130deg, #76b2fa38, #9d92ef45);
}
select {
  background: var(--meowv-os-raised);
  border-radius: 10px;
  padding: 8px;
}
</style>

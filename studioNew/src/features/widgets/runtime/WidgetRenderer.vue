<script lang="ts">
import { defineAsyncComponent } from 'vue';
import { WIDGET_REGISTRY } from '../registry';

const cards = new Map(
  WIDGET_REGISTRY.map(({ type, card }) => [
    type,
    defineAsyncComponent({ loader: card, delay: 0, suspensible: false }),
  ]),
);
</script>

<script setup lang="ts">
import { computed } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import type { Translate } from '@/i18n';

const props = defineProps<{
  item: DesktopItem;
  language: string;
  preview?: boolean;
  t: Translate;
}>();
const emit = defineEmits<{ 'open-detail': [item: DesktopItem]; 'open-url': [url: string] }>();
const card = computed(() => props.item.widgetType && cards.get(props.item.widgetType));
</script>

<template>
  <div class="h-full w-full" :inert="preview ? '' : undefined" :data-widget-body="item.widgetType">
    <component
      :is="card"
      v-if="card"
      :item="item"
      :size="item.widgetSize ?? 'medium'"
      :language="language"
      :preview="preview"
      :t="t"
      @open-detail="emit('open-detail', item)"
      @open-url="emit('open-url', $event)"
    />
    <div v-else class="flex h-full w-full items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">
        {{ t('widget.unknownType') }}: {{ item.widgetType ?? 'clock' }}
      </span>
    </div>
  </div>
</template>

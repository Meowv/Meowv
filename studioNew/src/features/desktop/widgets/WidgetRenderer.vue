<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem, WidgetType } from '@/types/desktop'
import { getWidgetDefinition } from '../registry/widgetRegistry'
import ClockWidget from '../widgets/ClockWidget.vue'
import CalendarWidget from '../widgets/CalendarWidget.vue'
import CountdownWidget from '../widgets/CountdownWidget.vue'
import CalculatorWidget from '../widgets/CalculatorWidget.vue'
import StickyNoteWidget from '../widgets/StickyNoteWidget.vue'
import WeatherWidget from '../widgets/WeatherWidget.vue'
import TrendingWidget from '../widgets/TrendingWidget.vue'
import { previewTrending, previewWeather } from './widgetPreviewData'

/**
 * 组件渲染器。
 *
 * 纯分发：容器（`DesktopWidgetTile`）负责外框、跨度与拖拽行为，本组件决定绘制哪个主体。
 * 分发与外框分离，使组件可以脱离桌面单独单测。
 *
 * 没有渲染空框的 `default` 兜底：未知类型是注册表 bug，应当显式暴露，
 * 否则静默的空磁贴看起来像样式问题。
 */

const props = defineProps<{
  item: DesktopItem
  language: string
  preview?: boolean
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'open-detail', item: DesktopItem): void
  (event: 'open-url', url: string): void
}>()

const definition = computed(() => (props.item.widgetType ? getWidgetDefinition(props.item.widgetType) : undefined))
const size = computed(() => props.item.widgetSize ?? 'medium')
const config = computed(() => {
  if (props.preview && props.item.widgetType === 'stickyNote') {
    return { widgetType: 'stickyNote', content: props.t('widget.gallery.sampleNote'), color: 'yellow' }
  }
  if (props.preview && props.item.widgetType === 'countdown') {
    return { widgetType: 'countdown', eventName: props.t('widget.gallery.sampleEvent') }
  }
  return props.item.widgetConfig
})
const weather = computed(() => props.preview ? previewWeather(props.t) : undefined)
const trending = computed(() => props.preview && isTrending.value
  ? previewTrending(props.item.widgetType, props.t)
  : undefined)

const TRENDING_LABEL_KEY: Record<string, string> = {
  githubTrending: 'widget.githubTrending',
  bilibiliHot: 'widget.bilibiliHot',
  weiboHot: 'widget.weiboHot',
}

const TRENDING_ICON: Record<string, string> = {
  githubTrending: '🐙',
  bilibiliHot: '📺',
  weiboHot: '🔥',
}

const isTrending = computed(
  () =>
    props.item.widgetType !== undefined &&
    ['githubTrending', 'bilibiliHot', 'weiboHot'].includes(props.item.widgetType),
)

function asType(value: WidgetType | undefined): WidgetType {
  return value ?? 'clock'
}
</script>

<template>
  <div class="h-full w-full" :inert="preview" :data-widget-body="item.widgetType">
    <template v-if="item.widgetType === 'clock'">
      <ClockWidget :preview="preview" :size="size" :config="config as never" :language="language" />
    </template>

    <template v-else-if="item.widgetType === 'calendar'">
      <CalendarWidget :preview="preview" :size="size" :language="language" :t="t" @open-detail="emit('open-detail', item)" />
    </template>

    <template v-else-if="item.widgetType === 'countdown'">
      <CountdownWidget :preview="preview" :size="size" :config="config as never" :language="language" :t="t" />
    </template>

    <template v-else-if="item.widgetType === 'calculator'">
      <CalculatorWidget :t="t" @open="emit('open-detail', item)" />
    </template>

    <template v-else-if="item.widgetType === 'stickyNote'">
      <button type="button" class="h-full w-full text-left" :aria-label="t('widget.stickyNote')" @click.stop="emit('open-detail', item)">
        <StickyNoteWidget :size="size" :config="config as never" :t="t" />
      </button>
    </template>

    <template v-else-if="item.widgetType === 'weather'">
      <WeatherWidget :preview-data="weather" :size="size" :config="config as never" :language="language" :t="t" />
    </template>

    <template v-else-if="isTrending && item.widgetType">
      <TrendingWidget
        :preview-data="trending"
        :kind="item.widgetType as never"
        :size="size"
        :language="language"
        :config="config as never"
        :label="t(TRENDING_LABEL_KEY[item.widgetType] ?? 'widget.githubTrending')"
        :icon="TRENDING_ICON[item.widgetType] ?? '📰'"
        :t="t"
        @open-source="emit('open-url', $event)"
      />
    </template>

    <!-- 注册表 bug，不是样式问题：明确提示。 -->
    <div v-else class="flex h-full w-full items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">
        {{ t('widget.unknownType') }}: {{ asType(item.widgetType) }}
      </span>
    </div>

    <span v-if="!definition" class="sr-only">{{ t('widget.unknownType') }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem, WidgetType } from '@/types/desktop'
import { getWidgetDefinition } from '../registry/widgetRegistry'
import ClockWidget from '../widgets/ClockWidget.vue'
import CalendarWidget from '../widgets/CalendarWidget.vue'
import CountdownWidget from '../widgets/CountdownWidget.vue'
import CalculatorWidget from '../widgets/CalculatorWidget.vue'
import StickyNoteWidget from '../widgets/StickyNoteWidget.vue'
import ItToolsWidget from '../widgets/ItToolsWidget.vue'
import SystemMonitorWidget from '../widgets/SystemMonitorWidget.vue'
import WeatherWidget from '../widgets/WeatherWidget.vue'
import StockWidget from '../widgets/StockWidget.vue'
import ExchangeRateWidget from '../widgets/ExchangeRateWidget.vue'
import TrendingWidget from '../widgets/TrendingWidget.vue'

/**
 * Widget renderer.
 *
 * Pure dispatch: the container (`DesktopWidgetTile`) owns the frame, span and drag behaviour, and this
 * component decides which body to draw. Keeping dispatch separate from the frame is what lets a widget
 * be unit-tested without a desktop around it.
 *
 * There is no `default` fallback that renders an empty box: an unknown type is a registry bug and is
 * surfaced as such, because a silent empty tile looks like a styling problem instead.
 */

const props = defineProps<{
  item: DesktopItem
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'open-it-tools'): void
  (event: 'open-detail', item: DesktopItem): void
  (event: 'open-url', url: string): void
}>()

const definition = computed(() => (props.item.widgetType ? getWidgetDefinition(props.item.widgetType) : undefined))
const size = computed(() => props.item.widgetSize ?? 'medium')
const config = computed(() => props.item.widgetConfig)

const TRENDING_LABEL_KEY: Record<string, string> = {
  githubTrending: 'widget.githubTrending',
  bilibiliHot: 'widget.bilibiliHot',
  xiaohongshuHot: 'widget.xiaohongshuHot',
  weiboHot: 'widget.weiboHot',
  bbcNews: 'widget.bbcNews',
}

const TRENDING_ICON: Record<string, string> = {
  githubTrending: '🐙',
  bilibiliHot: '📺',
  xiaohongshuHot: '📕',
  weiboHot: '🔥',
  bbcNews: '📰',
}

const isTrending = computed(
  () =>
    props.item.widgetType !== undefined &&
    ['githubTrending', 'bilibiliHot', 'xiaohongshuHot', 'weiboHot', 'bbcNews'].includes(props.item.widgetType),
)

function asType(value: WidgetType | undefined): WidgetType {
  return value ?? 'clock'
}
</script>

<template>
  <div class="h-full w-full" :data-widget-body="item.widgetType">
    <template v-if="item.widgetType === 'clock'">
      <ClockWidget :size="size" :config="config as never" :language="language" />
    </template>

    <template v-else-if="item.widgetType === 'calendar'">
      <CalendarWidget :size="size" :language="language" :t="t" @open-detail="emit('open-detail', item)" />
    </template>

    <template v-else-if="item.widgetType === 'countdown'">
      <CountdownWidget :size="size" :config="config as never" :t="t" />
    </template>

    <template v-else-if="item.widgetType === 'calculator'">
      <CalculatorWidget :t="t" @open="emit('open-detail', item)" />
    </template>

    <template v-else-if="item.widgetType === 'stickyNote'">
      <button type="button" class="h-full w-full text-left" :aria-label="t('widget.stickyNote')" @click.stop="emit('open-detail', item)">
        <StickyNoteWidget :size="size" :config="config as never" :t="t" />
      </button>
    </template>

    <template v-else-if="item.widgetType === 'itTools'">
      <ItToolsWidget :t="t" @open="emit('open-it-tools')" />
    </template>

    <template v-else-if="item.widgetType === 'systemMonitor'">
      <SystemMonitorWidget :size="size" :t="t" />
    </template>

    <template v-else-if="item.widgetType === 'weather'">
      <WeatherWidget :size="size" :config="config as never" :language="language" :t="t" />
    </template>

    <template v-else-if="item.widgetType === 'stock'">
      <StockWidget :size="size" :config="config as never" :t="t" />
    </template>

    <template v-else-if="item.widgetType === 'exchangeRate'">
      <ExchangeRateWidget :size="size" :config="config as never" :t="t" />
    </template>

    <template v-else-if="isTrending && item.widgetType">
      <TrendingWidget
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

    <!-- Registry bug, not a styling issue: say so loudly. -->
    <div v-else class="flex h-full w-full items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-red-300/80">
        {{ t('widget.unknownType') }}: {{ asType(item.widgetType) }}
      </span>
    </div>

    <span v-if="!definition" class="sr-only">{{ t('widget.unknownType') }}</span>
  </div>
</template>

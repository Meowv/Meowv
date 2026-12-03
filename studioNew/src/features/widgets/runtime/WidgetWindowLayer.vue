<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import type { WindowGateway, WindowView } from '@/contracts/windows';
import { centredRect } from '@/shared/windows/geometry';
import type { WidgetHost } from '../contract';
import { getWidgetDefinition, WIDGET_REGISTRY } from '../registry';
import { isWidgetConfigurable } from './widgetConfigurable';
import WidgetConfigPanel from './WidgetConfigPanel.vue';

const props = defineProps<{
  windows: WindowGateway;
  host: WidgetHost;
  language: string;
  t: Translate;
  findItem: (id: string) => DesktopItem | undefined;
  itemTitle: (item: DesktopItem) => string;
  saveConfig: (id: string, config: WidgetConfig, size: WidgetSize) => void;
}>();

const DETAIL = 'widget-detail';
const CONFIG = 'widget-config';
const detailComponents = new Map(
  WIDGET_REGISTRY.flatMap(({ type, detail }) =>
    detail ? [[type, defineAsyncComponent(detail.load)] as const] : [],
  ),
);
const detailId = computed(() => props.windows.payloadFor(DETAIL));
const detailItem = computed(() => (detailId.value ? props.findItem(detailId.value) : undefined));

watch(detailItem, (item) => {
  if (!item && detailId.value) props.windows.closeWindow(DETAIL);
});

function configTitle(item: DesktopItem): string {
  return `${props.itemTitle(item)} · ${props.t('widget.config.title')}`;
}

function openWidgetConfig(item: DesktopItem): void {
  if (!isWidgetConfigurable(item)) return;
  props.windows.openWindow(
    CONFIG,
    configTitle(item),
    {
      initialRect: (viewport) => centredRect(640, 560, viewport),
    },
    item.id,
  );
}

function openWidgetDetail(item: DesktopItem): void {
  const detail = getWidgetDefinition(item.widgetType)?.detail;
  if (!detail) {
    openWidgetConfig(item);
    return;
  }
  props.windows.openWindow(DETAIL, props.t(detail.titleKey), detail.placement, item.id);
}

function save(id: string, config: WidgetConfig, size: WidgetSize): void {
  props.saveConfig(id, config, size);
  props.windows.closeWindow(CONFIG);
}

function resolveWindow(id: string): WindowView | undefined {
  const payloadId = props.windows.payloadFor(id);
  if (!payloadId) return undefined;
  const item = props.findItem(payloadId);
  if (!item) return undefined;
  if (id === CONFIG) {
    return {
      title: configTitle(item),
      component: WidgetConfigPanel,
      key: item.id,
      props: { item, language: props.language, t: props.t },
      listeners: { save },
    };
  }
  if (id !== DETAIL || !item.widgetType) return undefined;
  const detail = getWidgetDefinition(item.widgetType)?.detail;
  const component = detailComponents.get(item.widgetType);
  if (!detail || !component) return undefined;
  const frame = detail.frame?.(item);
  const edit = () => {
    if (!isWidgetConfigurable(item)) return;
    openWidgetConfig(item);
    props.windows.closeWindow(DETAIL, CONFIG);
  };
  return {
    title: props.t(detail.titleKey),
    component,
    key: item.id,
    props: { item, language: props.language, t: props.t, host: props.host },
    listeners: {
      edit,
      'update-config': (config: WidgetConfig, snapshot: boolean) =>
        props.host.updateConfig(item.id, config, snapshot),
      'add-widget': props.host.addWidget,
    },
    strongGlass: true,
    headerStyle: frame?.headerStyle,
    titleStyle: frame?.titleStyle,
    tintedHeader: frame?.tintedHeader,
    edit: isWidgetConfigurable(item)
      ? { label: props.t('desktop.editItem'), run: edit }
      : undefined,
    titleAction: frame?.titleAction
      ? { component: frame.titleAction, props: { item, t: props.t } }
      : undefined,
  };
}

defineExpose({ openWidgetConfig, openWidgetDetail });
</script>

<template>
  <slot :resolve-window="resolveWindow" />
</template>

<script setup lang="ts">
import { defineAsyncComponent, reactive } from 'vue';
import { getSystemApp } from '@/domain/systemApps';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import type { WindowGateway, WindowView, WindowViewSource } from '@/contracts/windows';
import { widgetConfigWindowRect, type Viewport } from '@/shared/windows/geometry';
import type { WidgetConfigSaveState, WidgetHost } from '../contract';
import {
  createDefaultConfig,
  getWidgetDefinition,
  widgetAppDefinition,
  WIDGET_REGISTRY,
} from '../registry';
import { isWidgetConfigurable } from './widgetConfigurable';
import WidgetConfigPanel from './WidgetConfigPanel.vue';
import WidgetConfigTitleAction from './WidgetConfigTitleAction.vue';

const props = defineProps<{
  windows: WindowGateway;
  host: WidgetHost;
  hostForSource?: (id: string) => WidgetHost;
  language: string;
  timeZone?: string;
  t: Translate;
  findItem: (id: string) => DesktopItem | undefined;
  itemTitle: (item: DesktopItem) => string;
  saveConfig: (id: string, config: WidgetConfig, size?: WidgetSize) => boolean | void;
}>();

const DETAIL = 'widget-detail:';
const CONFIG = 'widget-config:';
const detailComponents = new Map(
  WIDGET_REGISTRY.flatMap(({ type, detail }) =>
    detail ? [[type, defineAsyncComponent(detail.load)] as const] : [],
  ),
);
// State shared by the title action and body belongs to this window instance.
const detailStates = new WeakMap<WindowViewSource, object>();
const configSaveStates = new WeakMap<WindowViewSource, WidgetConfigSaveState>();

function configSaveState(window: WindowViewSource): WidgetConfigSaveState {
  let state = configSaveStates.get(window);
  if (!state) {
    state = reactive({ canSave: true, saving: false, validating: false });
    configSaveStates.set(window, state);
  }
  return state;
}

function configTitle(item: DesktopItem): string {
  return `${props.itemTitle(item)} · ${props.t('widget.config.title')}`;
}

function openWidgetConfig(item: DesktopItem): void {
  if (!isWidgetConfigurable(item)) return;
  props.windows.openWindow(
    CONFIG + item.id,
    configTitle(item),
    {
      initialRect: (viewport) =>
        widgetConfigWindowRect(
          viewport,
          getWidgetDefinition(item.widgetType)?.config.compact ? 380 : undefined,
        ),
      compact: true,
      contentSized: true,
    },
    item.id,
    { modal: false, replaceId: DETAIL + item.id },
  );
}

function openWidgetDetail(item: DesktopItem): void {
  if (props.windows.activateWindow(CONFIG + item.id)) return;
  const definition = getWidgetDefinition(item.widgetType);
  const detail = definition?.detail;
  const appId = definition?.appId;
  const app = appId && getSystemApp(appId);
  if (app && props.windows.openFeature?.(app.windowId, item.id)) return;
  if (!detail) {
    openWidgetConfig(item);
    return;
  }
  props.windows.openWindow(DETAIL + item.id, props.t(detail.titleKey), detail.placement, item.id, {
    modal: false,
    replaceId: CONFIG + item.id,
  });
}

function resolveWindow(window: WindowViewSource): WindowView | undefined {
  const { id, payloadId, minimized } = window;
  const appDefinition = widgetAppDefinition(id);
  if (!appDefinition && (!payloadId || (!id.startsWith(DETAIL) && !id.startsWith(CONFIG))))
    return undefined;
  const source = payloadId ? props.findItem(payloadId) : undefined;
  const sourceDefinition = getWidgetDefinition(source?.widgetType);
  const widget =
    !appDefinition || sourceDefinition?.appId === appDefinition.appId ? source : undefined;
  const item: DesktopItem | undefined =
    widget ??
    (appDefinition && {
      id,
      title: props.t(appDefinition.meta.labelKey),
      type: 'widget',
      widgetType: appDefinition.type,
      widgetSize: appDefinition.layout.defaultSize,
      widgetConfig: createDefaultConfig(appDefinition.type),
    });
  const definition = appDefinition ?? sourceDefinition;
  const host = payloadId ? (props.hostForSource?.(payloadId) ?? props.host) : props.host;
  if (item?.type !== 'widget' || !definition) return undefined;

  const app = definition.appId && getSystemApp(definition.appId);
  const dock =
    appDefinition && app
      ? { key: app.id, title: props.t(app.titleKey), icon: app.icon, showUnpinned: true }
      : { key: item.id, title: props.itemTitle(item), icon: definition.meta.icon };
  const context = { item, language: props.language, timeZone: props.timeZone, t: props.t };
  if (id.startsWith(CONFIG)) {
    const saveState = configSaveState(window);
    return {
      title: configTitle(item),
      dock,
      component: WidgetConfigPanel,
      props: { ...context, saveState },
      titleAction: { component: WidgetConfigTitleAction, props: { t: props.t, saveState } },
      listeners: {
        save: (itemId: string, config: WidgetConfig, size?: WidgetSize) => {
          if (props.saveConfig(itemId, config, size) === false) return;
          props.windows.closeWindow(id);
        },
      },
    };
  }

  const detail = definition.detail;
  const component = detailComponents.get(definition.type);
  if (!detail || !component) return undefined;
  const addHost = detail.addTarget === 'desktop' ? props.host : host;
  const edit = () => {
    if (widget) openWidgetConfig(widget);
  };
  let detailState = detailStates.get(window);
  if (!detailState && detail.createState) {
    detailState = detail.createState();
    detailStates.set(window, detailState);
  }
  const frame = detail.frame?.(item, detailState);
  const stateProps = detailState ? { detailState } : {};
  return {
    title: props.t(detail.titleKey),
    dock,
    component,
    key: host !== props.host ? payloadId : undefined,
    props: {
      ...context,
      ...stateProps,
      minimized,
      host: addHost === host ? host : { ...addHost, updateConfig: host.updateConfig },
      ...(frame?.resizesWithContent
        ? {
            resizeTo: (width: number, height: number, minimum?: Viewport) =>
              props.windows.resizeTo?.(id, width, height, minimum),
          }
        : {}),
    },
    listeners: {
      edit,
      'update-config': (config: WidgetConfig, snapshot: boolean) =>
        host.updateConfig(item.id, config, snapshot),
      'add-widget': addHost.addWidget,
    },
    strongGlass: true,
    desktopApp: !!appDefinition,
    flushFullscreen: detail.flushFullscreen,
    headerStyle: frame?.headerStyle,
    titleStyle: frame?.titleStyle,
    tintedHeader: frame?.tintedHeader,
    edit:
      detail.editSource !== false && widget && isWidgetConfigurable(widget)
        ? { label: props.t('desktop.editItem'), run: edit }
        : undefined,
    titleAction: frame?.titleAction
      ? { component: frame.titleAction, props: { item, t: props.t, ...stateProps } }
      : undefined,
    titleActionStart: frame?.titleActionStart,
    titleActions: frame?.titleActions?.map((component) => ({
      component,
      props: { item, t: props.t, ...stateProps },
    })),
  };
}

defineExpose({ openWidgetConfig, openWidgetDetail });
</script>

<template>
  <slot :resolve-window="resolveWindow" />
</template>

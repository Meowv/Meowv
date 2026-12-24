import type { AsyncComponentLoader, Component, CSSProperties } from 'vue';
import type { Viewport, WindowPlacement } from '@/shared/windows/geometry';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import type { Translate } from '@/i18n';
import type { AppIconName } from '@/shared/icons/types';

export interface WidgetCardProps {
  item: DesktopItem;
  size: WidgetSize;
  language: string;
  /** 设置页选定的生效时区（IANA）。缺省时按浏览器时区处理。 */
  timeZone?: string;
  preview?: boolean;
  surface?: 'desktop' | 'center';
  t: Translate;
}

export interface WidgetHost {
  canAddWidget: () => boolean;
  /** 返回 false 表示布局未接受该组件。 */
  addWidget: (type: WidgetType, size: WidgetSize, config: WidgetConfig) => boolean | void;
  updateConfig: (itemId: string, config: WidgetConfig, snapshot: boolean) => void;
  /** 当前宿主是否已有指向该目标时刻的倒计时。 */
  hasCountdown?: (targetDate: string) => boolean;
}

export interface WidgetDetailProps {
  item: DesktopItem;
  language: string;
  /** 设置页选定的生效时区（IANA）。缺省时按浏览器时区处理。 */
  timeZone?: string;
  t: Translate;
  host: WidgetHost;
  minimized?: boolean;
  resizeTo?: (width: number, height: number, minimum?: Viewport) => void;
}

export type WidgetDetailEvents = {
  edit: [];
  'update-config': [config: WidgetConfig, snapshot: boolean];
  'add-widget': [type: WidgetType, size: WidgetSize, config: WidgetConfig];
  close: [];
};

export interface WidgetConfigSaveState {
  save?: () => void | Promise<void>;
  canSave: boolean;
  validating: boolean;
  saving: boolean;
}

export interface WidgetConfigEditorProps {
  size?: WidgetSize;
  draft: Readonly<Record<string, unknown>>;
  language: string;
  timeZone?: string;
  t: Translate;
}

type Field = { key: string; labelKey: string };
type Option = { value: string; labelKey: string };
export type ConfigField =
  | (Field & { kind: 'text' | 'textarea'; placeholderKey?: string; maxLength?: number })
  | (Field & { kind: 'select'; options: readonly Option[] })
  | (Field & { kind: 'color'; options: readonly (Option & { color: string })[] });

export interface WidgetDetailDefinition {
  load: AsyncComponentLoader;
  titleKey: string;
  placement: WindowPlacement;
  /** 全屏时是否像桌面应用一样铺满整个视口。 */
  flushFullscreen?: boolean;
  createState?: () => object;
  editSource?: boolean;
  /** 明确添加到桌面的操作不跟随打开详情的小组件来源。 */
  addTarget?: 'desktop' | 'source';
  frame?: (
    item: DesktopItem,
    detailState?: object,
  ) => {
    headerStyle: CSSProperties;
    titleStyle: CSSProperties;
    tintedHeader: boolean;
    titleAction?: Component;
    titleActionStart?: boolean;
    /** 标题栏右侧的附加操作。 */
    titleActions?: Component[];
    resizesWithContent?: boolean;
  };
}

type ConfigError = { field: string; messageKey: string } | undefined;

export interface WidgetPreset<T extends WidgetType = WidgetType> {
  id: string;
  size: WidgetSize;
  labelKey?: string;
  config?: WidgetConfig<T>;
}

export interface WidgetDefinition<T extends WidgetType = WidgetType> {
  type: T;
  appId?: string;
  meta: {
    icon: AppIconName;
    order: number;
    labelKey: string;
    keywords: readonly string[];
    source: 'local' | 'remote' | 'platform';
  };
  gallery?: {
    group?: WidgetType;
    sizes?: readonly WidgetSize[];
    presets?: readonly WidgetPreset<T>[];
  };
  card: AsyncComponentLoader;
  detail?: WidgetDetailDefinition;
  interaction?: { contextMenuEdit?: boolean; interactive?: boolean };
  layout: {
    defaultSize: WidgetSize;
    sizes: readonly WidgetSize[];
    material?: 'weather' | 'feed';
    legacySizes?: readonly WidgetSize[];
    unframedSizes?: readonly WidgetSize[];
  };
  config: {
    compact?: boolean;
    fields?: readonly ConfigField[];
    sizes?: readonly WidgetSize[];
    default?: () => WidgetConfig<T>;
    normalize?: (config: WidgetConfig, size?: WidgetSize) => WidgetConfig;
    validate?: (draft: Record<string, unknown>) => ConfigError | Promise<ConfigError>;
    backupKeys?: readonly string[];
    backupStructuredKeys?: readonly string[];
    backupErrorField?: (draft: Record<string, unknown>) => string | undefined;
  };
  configEditor?: AsyncComponentLoader;
}

export type WidgetSelection = {
  type: WidgetType;
  size: WidgetSize;
  presetId?: string;
  config?: WidgetConfig;
};

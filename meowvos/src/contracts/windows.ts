import type { WindowFiles } from './files';
import type { SystemApp } from '@/domain/systemApps';
import type { Translate } from '@/i18n';
import type { IconSource } from '@/shared/site-icons/icons';
import type { AppIconName, UiIconName } from '@/shared/icons/types';
import type { Component, CSSProperties } from 'vue';
import type { Viewport, WindowPlacement } from '@/shared/windows/geometry';

export interface WindowOpenOptions {
  modal?: boolean;
  featureId?: string;
  widgetSourceId?: string;
  replaceId?: string;
  /** Application identity, stable when one window view is replaced by another. */
  stageKey?: string;
  /** A feature window can join the workspace while retaining its ordinary modal behavior. */
  stageManaged?: boolean;
  /** Windows locked to their group cannot be detached in Stage Manager. */
  stageLocked?: boolean;
  /** Closing the parent also closes this window. */
  parentId?: string;
}

export interface WindowViewSource {
  id: string;
  title: string;
  payloadId?: string;
  minimized: boolean;
  featureId?: string;
  widgetSourceId?: string;
}

export interface WindowGateway {
  isOpen?: (id: string) => boolean;
  openFeature?: (id: string, payloadId?: string, widgetSourceId?: string) => boolean;
  openWindow: (
    id: string,
    title: string,
    placement: WindowPlacement,
    payloadId?: string,
    options?: WindowOpenOptions,
  ) => void;
  closeWindow: (id: string) => void;
  minimizeWindow?: (id: string) => boolean;
  activateWindow: (id: string) => boolean;
  resizeTo?: (id: string, width: number, height: number, minimum?: Viewport) => void;
}

export interface FeatureWindowContext {
  id: string;
  payloadId?: string;
  t: Translate;
  windows: WindowGateway;
  visible: boolean;
  suspended?: boolean;
  /** 是否可收取窗口级快捷键；窗口可见不等于处于最前台。 */
  isForeground?: () => boolean;
  addNoteWidget?: (id: string) => boolean;
  addNoteWidgetLabel?: string;
  appLauncher?: AppLauncherHost;
  files?: WindowFiles;
}

export interface AppLauncherHost {
  apps: () => readonly SystemApp[];
  interactive: () => boolean;
  order: () => readonly string[];
  saveOrder: (ids: readonly string[]) => void;
  hasShortcut: (id: string) => boolean;
  toggleShortcut: (id: string) => void;
  isPinned: (id: string) => boolean;
  togglePin: (id: string) => void;
  dragging: (active: boolean) => void;
  drop: (id: string, x: number, y: number, commit: boolean) => 'desktop' | 'dock' | undefined;
}

export interface DockPin {
  key: string;
  title: string;
  icon: AppIconName | UiIconName;
  site?: IconSource;
  folderCover?: { side: 1 | 2 | 3; items: readonly (IconSource & { id: string })[] };
}

export interface DockEntry extends DockPin {
  desktopShortcut?: boolean;
  pinned?: boolean;
  windowId?: string;
  minimized?: boolean;
}

export interface WindowView {
  title: string;
  /** 标题栏的状态标记，与可变化的窗口标题分开显示。 */
  titleBadge?: string;
  beforeClose?: () => void | boolean | Promise<void | boolean>;
  dock?: { key: string; icon: AppIconName | UiIconName; title: string; showUnpinned?: boolean };
  component: Component;
  /** 暂时让出桌面的指针区域，保留窗口实例与内容状态。 */
  hidden?: boolean;
  key?: string;
  props?: Record<string, unknown>;
  listeners?: Record<string, (...args: never[]) => void>;
  strongGlass?: boolean;
  /** 全屏时铺满整个视口，不受桌面顶部与 Dock 安全区影响。 */
  flushFullscreen?: boolean;
  headerStyle?: CSSProperties;
  titleStyle?: CSSProperties;
  /** 窗口外框的样式，可携带窗口级 CSS 变量（如入场动效参数）。 */
  frameStyle?: CSSProperties;
  /** 关闭前播放缩放淡出的时长（毫秒）；未设置则立即关闭。 */
  exitAnimation?: number;
  customTitle?: boolean;
  desktopApp?: boolean;
  tintedHeader?: boolean;
  edit?: { label: string; run: () => void };
  titleAction?: WindowTitleAction;
  /** 将标题栏操作放在左侧指示灯旁，而不是右侧控制区。 */
  titleActionStart?: boolean;
  /** 标题栏右侧的附加操作，可同时存在多个。 */
  titleActions?: WindowTitleAction[];
}

export interface WindowTitleAction {
  component: Component;
  props: Record<string, unknown>;
}

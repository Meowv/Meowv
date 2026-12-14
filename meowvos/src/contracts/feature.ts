import type { FileAssociation } from '@/domain/file';
import type { FeatureWindowContext, WindowView } from './windows';
import type { AsyncComponentLoader } from 'vue';
import type { RouteRecordRaw } from 'vue-router';
import type { WindowPlacement } from '@/shared/windows/geometry';
import type { Translate } from '@/i18n';
import type { AppIconName, UiIconName } from '@/shared/icons/types';

/** 功能提供的导航元数据；应用外壳完全由它驱动。 */
export interface FeatureNav {
  labelKey: string;
  icon: UiIconName;
  order?: number;
}

export interface FeatureWindow {
  id: string;
  load: AsyncComponentLoader;
  files?: FileAssociation;
  placement: WindowPlacement;
  floating?: boolean;
  customTitle?: boolean;
  desktopApp?: boolean;
  showInDock?: boolean;
  instanceId?: (payloadId?: string) => string | undefined;
  context?: (context: FeatureWindowContext) => Partial<WindowView>;
  stage?: { key: string; icon: AppIconName };
  titleKey: string | ((payload?: string) => string);
  props?: (translate: Translate, payload?: string) => Record<string, unknown>;
}

/** 每个功能目录的 barrel 文件都必须导出的契约。 */
export interface FeatureApp {
  id: string;
  path?: string;
  nav?: FeatureNav;
  /** 只有提供整页入口的功能才填写；纯窗口功能留空。 */
  routes?: RouteRecordRaw[];
  windows?: readonly FeatureWindow[];
  capability?: string;
}

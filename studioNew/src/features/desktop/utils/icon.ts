/**
 * 图标呈现辅助。
 *
 * 解析策略位于 `@/features/providers`，桌面与探索窗口共用同一来源：
 * favicon base 为空表示“未配置代理”，此时生成确定的字母图标，
 * 不会向失败路径发请求。
 *
 * 本模块保留原有导入路径，桌面组件无需修改。
 */
export {
  ICON_FALLBACK_COLORS,
  fallbackColor,
  folderPreviewNodes,
  initialOf,
  resolveIcon,
} from '@/features/providers/icons'
export type { IconKind, IconSource, ResolvedIcon } from '@/features/providers/icons'

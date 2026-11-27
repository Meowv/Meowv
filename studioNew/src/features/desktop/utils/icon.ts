/**
 * Icon presentation helpers.
 *
 * The resolution policy lives in `@/features/providers` so the desktop and the explore window share
 * one source of truth: an empty favicon base means "no proxy configured", which yields a
 * deterministic letter tile without firing a request to a failing path.
 *
 * This module keeps the original import path so the desktop components stay unchanged.
 */
export {
  ICON_FALLBACK_COLORS,
  fallbackColor,
  folderPreviewNodes,
  initialOf,
  resolveIcon,
} from '@/features/providers/icons'
export type { IconKind, IconSource, ResolvedIcon } from '@/features/providers/icons'

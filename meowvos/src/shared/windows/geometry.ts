/**
 * 浮动窗口几何。
 *
 * 转录自 `useFloatingWindow.tsx`（最小 420×360、视口边距 48px），并加入
 * `docs/baseline/tokens.md` §6 记录的各对话框默认尺寸。保持纯函数，
 * 使缩放行为可脱离浏览器单测。
 */

export const WINDOW_MIN_WIDTH = 420;
export const WINDOW_MIN_HEIGHT = 360;
/** 窗口必须离视口边缘多远，才始终可以抓住。 */
export const VIEWPORT_MARGIN = 48;

export interface Viewport {
  top?: number;
  /** 拖动时仅要求顶部这段高度可见，允许窗口下方移出屏幕。 */
  keepVisibleHeight?: number;
  /** 允许移出左右边缘时，至少保留这段标题栏。 */
  keepVisibleWidth?: number;
  width: number;
  height: number;
}

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowPlacement {
  initialRect: (viewport: Viewport) => WindowRect;
  /** 紧凑对话框使用自己的尺寸规则，不适用浮动窗口最小值。 */
  compact?: boolean;
  aboveDock?: boolean;
  maximizable?: boolean;
  /** 显式排除台前调度分组；默认由窗口是否可托管决定。 */
  stageManaged?: boolean;
  /** 打开时置于其他普通窗口上方。 */
  pinned?: boolean;
  /** 绿键直接在真全屏与打开尺寸之间切换。 */
  maximizeToFullscreen?: boolean;
  minimum?: Viewport;
  /** 内容较少的紧凑窗口按内容高度展示，初始矩形高度作为上限。 */
  contentSized?: boolean;
}

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

function fitAxis(position: number, size: number, available: number, preferredMinimum: number) {
  const minimum = Math.min(preferredMinimum, available);
  const length = Math.min(Math.max(size, minimum), available);
  const free = available - length;
  // 边距最多占剩余空间的 1/4（上限 48px），窗口越大边距越小，
  // 保证大窗口仍有一半剩余空间可以拖动，不会被两边边距锁死。
  const margin = Math.min(VIEWPORT_MARGIN, free / 4);
  return { offset: Math.min(Math.max(position, margin), free - margin), length };
}

/** 在小屏幕上仍保持桌面最小值与边距，同时让浮动窗口能放下。 */
export function clampWindowRect(
  rect: WindowRect,
  viewport: Viewport,
  minimum?: Viewport,
): WindowRect {
  const horizontal = fitAxis(
    rect.x,
    rect.width,
    viewport.width,
    minimum?.width ?? WINDOW_MIN_WIDTH,
  );
  const top = viewport.top ?? 0;
  const vertical = fitAxis(
    rect.y - top,
    rect.height,
    viewport.height,
    minimum?.height ?? WINDOW_MIN_HEIGHT,
  );
  const visibleWidth = Math.min(horizontal.length, viewport.keepVisibleWidth ?? horizontal.length);
  const x =
    viewport.keepVisibleWidth === undefined
      ? horizontal.offset
      : Math.max(visibleWidth - horizontal.length, Math.min(rect.x, viewport.width - visibleWidth));
  const visible = viewport.keepVisibleHeight;
  const y =
    visible === undefined
      ? vertical.offset + top
      : Math.max(top, Math.min(rect.y, top + viewport.height - Math.min(vertical.length, visible)));
  return {
    x,
    y,
    width: horizontal.length,
    height: vertical.length,
  };
}

/**
 * 应用一次缩放拖动。
 *
 * 每条边独立移动，对侧边保持固定。新宽高低于最小值时，
 * 移动的那条边停在边界，而不是让窗口突然跳变。
 */
export function resizeWindowRect(
  rect: WindowRect,
  handle: ResizeHandle,
  delta: { dx: number; dy: number },
  viewport: Viewport,
  minimum?: Viewport,
): WindowRect {
  const minWidth = Math.min(viewport.width, minimum?.width ?? WINDOW_MIN_WIDTH);
  const minHeight = Math.min(viewport.height, minimum?.height ?? WINDOW_MIN_HEIGHT);
  let { x, y, width, height } = rect;

  if (handle.includes('e')) {
    width = Math.max(minWidth, width + delta.dx);
  }
  if (handle.includes('s')) {
    height = Math.max(minHeight, height + delta.dy);
  }
  if (handle.includes('w')) {
    const nextWidth = Math.max(minWidth, width - delta.dx);
    x += width - nextWidth;
    width = nextWidth;
  }
  if (handle.includes('n')) {
    const nextHeight = Math.max(minHeight, height - delta.dy);
    y += height - nextHeight;
    height = nextHeight;
  }

  return clampWindowRect({ x, y, width, height }, viewport, minimum);
}

/** 原实现各对话框的尺寸偏好。 */
export const SETTINGS_WINDOW_SPEC = {
  width: 860,
  height: 580,
  minimum: { width: 720, height: 480 },
} as const;

export const EXPLORE_WINDOW_SPEC = {
  width: 1000,
  height: 680,
  minimum: { width: 720, height: 480 },
} as const;

export const AUTH_WINDOW_SPEC = {
  width: 384,
  /** `min(400, innerHeight − 96)` */
  maxHeight: 400,
  heightInset: 96,
} as const;

export const PROFILE_WINDOW_SPEC = {
  width: 448,
  maxHeight: 720,
  heightInset: 96,
} as const;

export const WIDGET_CONFIG_WINDOW_SPEC = {
  width: 640,
  maxHeight: 560,
  heightInset: 96,
} as const;

/** 「关于 MeowvOS」的品牌卡片宽度，高度由内容决定，`maxHeight` 只是上限。 */
export const ABOUT_WINDOW_SPEC = {
  width: 420,
  maxHeight: 560,
  heightInset: 96,
} as const;

/** 把给定尺寸的窗口在视口中居中。 */
export function centredRect(width: number, height: number, viewport: Viewport): WindowRect {
  return {
    x: Math.round((viewport.width - width) / 2),
    y: Math.round((viewport.height - height) / 2),
    width,
    height,
  };
}

/** 设置对话框的默认几何。 */
export function settingsWindowRect(viewport: Viewport): WindowRect {
  const { width, height, minimum } = SETTINGS_WINDOW_SPEC;
  return clampWindowRect(centredRect(width, height, viewport), viewport, minimum);
}

/** 收藏夹窗口的默认几何。 */
export function exploreWindowRect(viewport: Viewport): WindowRect {
  const { width, height, minimum } = EXPLORE_WINDOW_SPEC;
  return clampWindowRect(centredRect(width, height, viewport), viewport, minimum);
}

/** 登录对话框的默认几何。 */
export function authWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(AUTH_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN);
  const height = Math.min(
    AUTH_WINDOW_SPEC.maxHeight,
    viewport.height - AUTH_WINDOW_SPEC.heightInset,
  );

  // 登录对话框是模态框，不是浮动窗口：不适用 420×360 的浮动最小值
  // （原实现的 AuthModal 宽 384）。只需保证位置在屏幕内。
  const rect = centredRect(width, height, viewport);
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  };
}

/**
 * 组件配置对话框的默认几何。高度只作为上限，实际高度由内容决定。
 */
export function widgetConfigWindowRect(
  viewport: Viewport,
  preferredWidth: number = WIDGET_CONFIG_WINDOW_SPEC.width,
): WindowRect {
  const width = Math.min(preferredWidth, viewport.width - VIEWPORT_MARGIN);
  const height = Math.min(
    WIDGET_CONFIG_WINDOW_SPEC.maxHeight,
    viewport.height - WIDGET_CONFIG_WINDOW_SPEC.heightInset,
  );
  const rect = centredRect(width, height, viewport);
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  };
}

/**
 * 「关于 MeowvOS」的默认几何。与登录框一样居中，宽度固定，
 * 高度只作为内容自适应的上限。
 */
export function aboutWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(ABOUT_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN);
  const height = Math.min(
    ABOUT_WINDOW_SPEC.maxHeight,
    viewport.height - ABOUT_WINDOW_SPEC.heightInset,
  );
  const rect = centredRect(width, height, viewport);
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  };
}

/**
 * 全屏几何。退出时沿用记住的矩形，因此窗口会精确回到原处，
 * 而不是回到默认位置。
 */
export function toggleFullscreen(
  rect: WindowRect,
  viewport: Viewport,
): { rect: WindowRect; restored: WindowRect } {
  return {
    rect: { x: 0, y: viewport.top ?? 0, width: viewport.width, height: viewport.height },
    restored: rect,
  };
}

/** 层级策略：每次聚焦把窗口置顶，并设上限避免数值无限增长。 */
export const WINDOW_Z_BASE = 100;

/** 个人资料对话框的默认几何，与原账号窗口一样居中。 */
export function profileWindowRect(viewport: Viewport): WindowRect {
  const width = Math.min(PROFILE_WINDOW_SPEC.width, viewport.width - VIEWPORT_MARGIN);
  const height = Math.min(
    PROFILE_WINDOW_SPEC.maxHeight,
    viewport.height - PROFILE_WINDOW_SPEC.heightInset,
  );
  const rect = centredRect(width, height, viewport);
  return {
    x: Math.max(0, Math.min(rect.x, viewport.width - width)),
    y: Math.max(0, Math.min(rect.y, viewport.height - height)),
    width,
    height,
  };
}

import type { AppIconName, UiIconName } from '@/shared/icons/types';

/**
 * 右键菜单行定义。
 *
 * 单独成模块而非放在组件内：SFC 的 `<script setup>` 无法导出类型，
 * 而外壳构建菜单项列表时也需要同一类型。
 */
export interface MenuEntry {
  id: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  /** 在该行上方渲染分割线。 */
  divider?: boolean;
  /** 在菜单内横向排列的快捷选项。 */
  grid?: readonly MenuEntry[];
  /** 可选的右对齐提示，如 `15/15`。 */
  hint?: string;
  /** 菜单项的选中态：渲染勾号并暴露 `aria-checked`。 */
  checked?: boolean;
  /** 多选菜单项使用 checkbox 语义，而不是 radio。 */
  checkbox?: boolean;
  icon?: UiIconName;
  appIcon?: AppIconName;
  children?: readonly MenuEntry[];
  /** 子菜单内固定到滚动列表下方的操作。 */
  footer?: boolean;
  /** 行的独立末尾动作，和打开主项使用不同按钮及事件。 */
  sideAction?: { id: string; label: string; icon: UiIconName };
}

export interface WindowContextMenuPosition {
  x: number;
  y: number;
  trigger: HTMLElement;
  portal: HTMLElement;
  layer?: number;
}

/** 浮窗的毛玻璃会重定位并裁剪 fixed 元素；将视口菜单移出该窗口，仍在系统浮层之下。 */
export function windowContextMenuPosition(
  event: Pick<MouseEvent, 'currentTarget' | 'clientX' | 'clientY'>,
): WindowContextMenuPosition | undefined {
  const trigger = event.currentTarget;
  if (!(trigger instanceof HTMLElement)) return;
  const document = trigger.ownerDocument;
  const host = trigger.closest<HTMLElement>('[data-window-host]');
  const frame = host && trigger.closest<HTMLElement>('[data-window-frame]');
  const fullscreen = document.fullscreenElement;
  const portal =
    fullscreen instanceof HTMLElement && fullscreen.contains(trigger)
      ? fullscreen
      : (host ?? document.body);
  const z = frame ? Number.parseInt(frame.style.zIndex, 10) : Number.NaN;
  // 某些浏览器的键盘菜单事件没有指针坐标。
  const rect = !event.clientX && !event.clientY ? trigger.getBoundingClientRect() : undefined;
  return {
    x: rect?.left ?? event.clientX,
    y: rect?.bottom ?? event.clientY,
    trigger,
    portal,
    layer: Number.isFinite(z) ? z + 1 : undefined,
  };
}

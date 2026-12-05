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
}

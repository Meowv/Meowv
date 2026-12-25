import { isPopupEscape } from '@/shared/windows/popupFocus';

// 搜索框只消费用于清空内容的那次 Esc，下一次交给工具栏、目录或外层面板。
export function escapeSearch(event: KeyboardEvent, value: string) {
  if (!value || !isPopupEscape(event)) return value;
  event.preventDefault();
  event.stopPropagation();
  return '';
}

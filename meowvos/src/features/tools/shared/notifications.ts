import { onScopeDispose, watch, type WatchSource } from 'vue';
import { dismissToastKey, showToast, type ToastKind } from '@/shared/composables/useToast';

/** 持续性的输入/解析错误：用全局提示去重展示，恢复正常或组件卸载时撤掉。 */
export function useKeyedErrorToast(
  source: WatchSource<string>,
  key: string,
  kind: ToastKind = 'error',
): void {
  watch(
    source,
    (message) => {
      if (message) showToast(message, { kind, key });
      else dismissToastKey(key);
    },
    { immediate: true },
  );
  onScopeDispose(() => dismissToastKey(key));
}

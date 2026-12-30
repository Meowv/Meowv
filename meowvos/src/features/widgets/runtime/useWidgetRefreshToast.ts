import { onBeforeUnmount, useId, watch } from 'vue';
import type { RemoteState } from '@/shared/composables/useRemoteData';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';

/** Keep polling quiet. Report the result of a refresh that the user requested. */
export function useWidgetRefreshToast<T>(
  state: () => RemoteState<T>,
  refresh: () => void,
  formatMessage: (message: string) => string,
): () => void {
  const key = `widget-refresh:${useId()}`;
  let requested = false;

  watch(state, (result) => {
    if (!requested || result.status === 'loading') return;
    requested = false;
    if (result.status === 'error') showToast(formatMessage(result.message), { kind: 'error', key });
  });
  onBeforeUnmount(() => dismissToastKey(key));

  return () => {
    requested = true;
    dismissToastKey(key);
    refresh();
  };
}

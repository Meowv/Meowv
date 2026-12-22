import { inject, onScopeDispose, shallowRef, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';

// 只保存界面偏好，绝不在下次打开时替用户开启写回权限。
export function useLocalPreference<T>(
  key: string,
  initial: T,
  accept: (value: unknown) => boolean,
) {
  const storage = inject(BOOT_RESULT_KEY, undefined)?.scopeStorage.value;
  const value = shallowRef<T>(initial);
  let changed = false,
    disposed = false,
    restoring = false,
    timer = 0;
  const persist = () => {
    timer = 0;
    void storage?.setJson?.('ui:' + key, value.value).catch(() => {});
  };
  watch(
    value,
    () => {
      if (restoring) return;
      changed = true;
      clearTimeout(timer);
      timer = window.setTimeout(persist, 250);
    },
    { flush: 'sync' },
  );
  void storage
    ?.getJson?.<T>('ui:' + key)
    .then((saved) => {
      if (!disposed && !changed && saved !== null && accept(saved)) {
        restoring = true;
        value.value = saved;
        restoring = false;
      }
    })
    .catch(() => {});
  onScopeDispose(() => {
    disposed = true;
    if (timer) {
      clearTimeout(timer);
      persist();
    }
  });
  return value;
}

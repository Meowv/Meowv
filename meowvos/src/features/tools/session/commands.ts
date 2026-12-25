import { useWindowCommands } from '@/shared/windows/commands';
import type { Ref } from 'vue';
export function useFileCommands(
  props: { shown?: boolean },
  busy: Ref<boolean>,
  canSave: () => boolean,
  save: () => void,
  history: { undo: () => void; redo: () => void; past: Ref<unknown[]>; future: Ref<unknown[]> },
) {
  useWindowCommands(() =>
    props.shown
      ? [
          {
            id: 'file.tools-export',
            label: '导出副本',
            section: 'file',
            enabled: !busy.value && canSave(),
            invoke: save,
          },
          {
            id: 'edit.tools-undo',
            label: '撤销',
            section: 'edit',
            enabled: !busy.value && !!history.past.value.length,
            invoke: history.undo,
          },
          {
            id: 'edit.tools-redo',
            label: '重做',
            section: 'edit',
            enabled: !busy.value && !!history.future.value.length,
            invoke: history.redo,
          },
        ]
      : [],
  );
}

import { defaultT } from '@/i18n';
import { useWindowCommands, type WindowCommand } from '@/shared/windows/commands';
import { inject, watch, type InjectionKey, type Ref } from 'vue';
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
            label: defaultT('tools.exportCopy'),
            section: 'file',
            enabled: !busy.value && canSave(),
            invoke: save,
          },
          {
            id: 'edit.tools-undo',
            label: defaultT('common.undo'),
            section: 'edit',
            enabled: !busy.value && !!history.past.value.length,
            invoke: history.undo,
          },
          {
            id: 'edit.tools-redo',
            label: defaultT('common.redo'),
            section: 'edit',
            enabled: !busy.value && !!history.future.value.length,
            invoke: history.redo,
          },
        ]
      : [],
  );
}

export type Action = [
  id: string,
  label: string,
  invoke: () => unknown,
  enabled?: boolean,
  section?: WindowCommand['section'],
];
export const confirmationKey: InjectionKey<(message: string) => Promise<boolean>> =
  Symbol('tools-confirm');
export const activityKey: InjectionKey<(id: string, action: string) => void> =
  Symbol('tools-activity');
export const selectedActionKey: InjectionKey<(id: string, action: string) => void> =
  Symbol('tools-selected-action');
/** 向宿主同步工具内当前选中的类型，仅驱动标题栏收藏等界面状态，不写最近使用。 */
export function useSelectedAction(props: { id?: string; shown?: boolean }, action: () => string) {
  const report = inject(selectedActionKey, undefined);
  watch(
    [() => props.shown, action],
    ([shown]) => {
      if (shown && props.id) report?.(props.id, action());
    },
    { immediate: true },
  );
}
export function useToolCommands(props: { shown?: boolean; id?: string }, actions: () => Action[]) {
  const track = inject(activityKey, undefined);
  useWindowCommands(() =>
    props.shown
      ? actions().map(([id, label, run, enabled, section = 'tools']) => ({
          id: section + '.tools-' + props.id + '-' + id,
          section,
          label,
          enabled,
          invoke: async () => {
            await run();
          },
        }))
      : [],
  );
  return (action = '') => {
    if (props.id && props.shown) track?.(props.id, action);
  };
}

import { computed, shallowRef, watch } from 'vue';
import type { RecentFileActions, RecentFileItem } from '@/contracts/files';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import type { MenuEntry } from '@/shared/ui/contextMenu';

export const RECENT_ITEMS = 'file.recent';
const OPEN = 'file.recent.open:';
const REMOVE = 'file.recent.remove:';
const CLEAR = 'file.recent.clear';

export function useRecentFileMenu(
  getActions: () => RecentFileActions | undefined,
  t: Translate,
  application: boolean,
) {
  const rows = shallowRef<readonly RecentFileItem[]>([]);
  let listRevision = 0;
  let pending: object | undefined;
  async function refresh(): Promise<void> {
    const revision = ++listRevision;
    const actions = getActions();
    try {
      const loaded = (await actions?.list()) ?? [];
      if (listRevision === revision && getActions() === actions) rows.value = loaded;
    } catch {
      if (listRevision === revision && getActions() === actions) rows.value = [];
    }
  }
  watch(
    getActions,
    () => {
      listRevision++;
      rows.value = [];
    },
    { immediate: true, flush: 'sync' },
  );

  const entry = computed<MenuEntry>(() => ({
    id: RECENT_ITEMS,
    label: t('files.recent'),
    icon: 'clock',
    disabled: rows.value.length === 0,
    children: rows.value.length
      ? [
          ...rows.value.map((row): MenuEntry => ({
            id: OPEN + row.id,
            label: row.name,
            icon: 'file-text',
            hint: row.canReopen ? undefined : t('files.reselect'),
            sideAction: {
              id: REMOVE + row.id,
              label: t('files.remove', { name: row.name }),
              icon: 'close',
            },
          })),
          {
            id: CLEAR,
            label: t('files.clear'),
            hint: t(application ? 'files.clearAppScope' : 'files.clearBrowserScope'),
            footer: true,
            icon: 'delete',
          },
        ]
      : undefined,
  }));

  function handles(id: string) {
    return id === CLEAR || id.startsWith(OPEN) || id.startsWith(REMOVE);
  }

  async function choose(
    id: string,
    isCurrent: () => boolean,
    focus: (id?: string) => void,
    close: () => void,
  ): Promise<void> {
    const actions = getActions();
    if (pending || !actions || !isCurrent() || !handles(id)) return;
    const token = (pending = {});
    const current = () => getActions() === actions && isCurrent();
    try {
      if (id.startsWith(OPEN)) {
        const key = id.slice(OPEN.length);
        if (!rows.value.some(({ id }) => id === key)) return;
        const result = await actions.open(key, current);
        if (current()) {
          if (result === 'opened') close();
          else if (result === 'reselect' || result === 'cancelled') await refresh();
        }
        return;
      }

      const clear = id === CLEAR;
      const key = id.slice(REMOVE.length);
      const index = rows.value.findIndex(({ id }) => id === key);
      if (!clear && index < 0) return;
      const change = await (clear ? actions.clear(current) : actions.remove(key, current));
      if (change.count) {
        showToast(t(clear ? 'files.cleared' : 'files.removedRecord', { count: change.count }), {
          duration: 8000,
          action: {
            label: t('files.undo'),
            run: () => {
              void change.undo().then(
                (count) => {
                  if (count) showToast(t('files.recordsRestored', { count }));
                  if (getActions() === actions) void refresh();
                },
                () => {
                  /* 文件中心已提示可见的存储错误。 */
                },
              );
            },
          },
        });
      }
      if (current()) {
        await refresh();
        if (current()) {
          const next = !clear && rows.value[Math.min(index, rows.value.length - 1)];
          focus(next ? OPEN + next.id : undefined);
        }
      }
    } catch {
      if (current()) void refresh();
      // 文件中心负责错误提示，菜单保持原位。
    } finally {
      if (pending === token) pending = undefined;
    }
  }
  return { entry, refresh, choose, handles };
}

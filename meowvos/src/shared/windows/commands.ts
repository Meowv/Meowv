import type { RecentFileActions } from '@/contracts/files';
import type { UiIconName } from '@/shared/icons/types';
import { inject, onScopeDispose, shallowReactive, type InjectionKey } from 'vue';
import { composedClosest } from './popupFocus';

export const WINDOW_COMMAND_SECTIONS = [
  'app',
  'file',
  'edit',
  'format',
  'device',
  'playback',
  'tools',
  'view',
  'window',
  'help',
] as const;
export type WindowCommandSection = (typeof WINDOW_COMMAND_SECTIONS)[number];
export type WindowCommandSource = 'menu' | 'title';
export type WindowCommandContext = string | number | null | undefined;

export interface WindowCommand {
  id: string;
  section: WindowCommandSection;
  label: string;
  icon?: UiIconName;
  /** 标题栏同时显示图标和文案；未设置时仅显示图标（无图标则仅显示文案）。 */
  showLabel?: boolean;
  enabled?: boolean;
  checked?: boolean;
  /** 互斥的选中项使用菜单单选语义；不互斥的开关保持复选。 */
  radio?: boolean;
  expanded?: boolean;
  controls?: string;
  placement?: 'leading' | 'trailing';
  invoke: (source: WindowCommandSource) => void | Promise<unknown>;
}

export interface WindowCommandProvider {
  entries: () => readonly WindowCommand[];
  context: () => WindowCommandContext;
  title?: () => string | undefined;
}

export const WINDOW_COMMAND_BIND: InjectionKey<(provider: WindowCommandProvider) => () => void> =
  Symbol('window-command-bind');

/** 功能局部保有状态和操作；宿主只登记当前组件的可用出口。 */
export function useWindowCommands(
  entries: WindowCommandProvider['entries'],
  context: WindowCommandProvider['context'] = () => undefined,
  title?: WindowCommandProvider['title'],
): boolean {
  const bind = inject(WINDOW_COMMAND_BIND, undefined);
  if (!bind) return false;
  onScopeDispose(bind({ entries, context, title }));
  return true;
}

export function windowCommandButton(
  within: Element | undefined | null,
  id: string,
): HTMLButtonElement | undefined {
  const frame = composedClosest(within, '[data-window-frame]');
  return Array.from(
    frame?.querySelectorAll<HTMLButtonElement>('button[data-window-command]') ?? [],
  ).find((button) => button.dataset.windowCommand === id);
}

const HOST = Symbol('window-host-commands');
type Resolved = {
  token: symbol;
  provider: WindowCommandProvider;
  subject: WindowCommandContext;
  entry: WindowCommand;
};

export interface WindowCommandSnapshot {
  current: () => boolean;
  entries: () => readonly WindowCommand[];
  run: (id: string, source: WindowCommandSource) => boolean;
}

export interface WindowCommandTarget {
  id: string;
  recentFiles?: RecentFileActions;
  entries: () => readonly WindowCommand[];
  open: () => WindowCommandSnapshot | undefined;
}

export function createWindowCommandRegistry(
  owns: (windowId: string) => boolean,
  epoch: () => number,
  hostEntries: (windowId: string) => readonly WindowCommand[] = () => [],
  onError?: (error: unknown) => void,
) {
  const providers = shallowReactive(
    new Map<symbol, { id: string; provider: WindowCommandProvider }>(),
  );
  function register(id: string, provider: WindowCommandProvider): () => void {
    const key = Symbol(id);
    providers.set(key, { id, provider });
    return () => void providers.delete(key);
  }
  function resolve(id: string): Resolved[] {
    const list: Resolved[] = [];
    const host: WindowCommandProvider = {
      entries: () => hostEntries(id),
      context: () => undefined,
    };
    const append = (token: symbol, provider: WindowCommandProvider) => {
      const subject = provider.context();
      for (const entry of provider.entries()) list.push({ token, provider, subject, entry });
    };
    for (const [token, item] of providers) if (item.id === id) append(token, item.provider);
    append(HOST, host);
    const ids = new Set<string>();
    const conflicts = new Set<string>();
    for (const { entry } of list) {
      if (!entry.id || ids.has(entry.id)) conflicts.add(entry.id);
      ids.add(entry.id);
    }
    // 模糊 ID 不选任何一个，避免把同名动作派发给错误目标。
    return list.filter(({ entry }) => !conflicts.has(entry.id));
  }
  function title(id: string): string | undefined {
    for (const item of providers.values()) {
      const value = item.id === id ? item.provider.title?.()?.trim() : undefined;
      if (value) return value;
    }
    return undefined;
  }
  function entries(id: string): WindowCommand[] {
    return resolve(id).map((row) => row.entry);
  }
  function open(id: string): WindowCommandSnapshot | undefined {
    if (!owns(id)) return;
    const revision = epoch();
    const rows = resolve(id);
    const original = new Map(rows.map((row) => [row.entry.id, row]));
    const scopes = new Map(
      rows.filter(({ token }) => token !== HOST).map((row) => [row.token, row]),
    );
    let consumed = false;
    function current(): boolean {
      return (
        !consumed &&
        revision === epoch() &&
        owns(id) &&
        [...scopes].every(
          ([token, row]) =>
            providers.get(token)?.provider === row.provider &&
            Object.is(row.provider.context(), row.subject),
        )
      );
    }
    function available(): WindowCommand[] {
      if (!current()) return [];
      return resolve(id)
        .filter((row) => {
          const saved = original.get(row.entry.id);
          return (
            saved &&
            saved.token === row.token &&
            saved.entry.section === row.entry.section &&
            Object.is(saved.subject, row.subject)
          );
        })
        .map((row) => row.entry);
    }
    function run(key: string, source: WindowCommandSource): boolean {
      const entry = available().find((row) => row.id === key);
      if (!entry || entry.enabled === false) return false;
      consumed = true;
      // 不等待 Vue 更新或 Promise：保留原生文件选择、播放等操作需要的用户激活。
      try {
        const result = entry.invoke(source);
        if (result) void result.catch((error: unknown) => onError?.(error));
      } catch (error) {
        onError?.(error);
      }
      return true;
    }
    return { current, entries: available, run };
  }
  return { register, title, entries, open };
}

export type WindowCommandRegistry = ReturnType<typeof createWindowCommandRegistry>;
export const WINDOW_COMMAND_REGISTRY: InjectionKey<WindowCommandRegistry> =
  Symbol('window-command-registry');

/** 点本窗口的命令不等同于点击抽屉外部；不能据顶栏当前焦点猜测窗口。 */
export function isWindowCommandMenuTarget(
  target: EventTarget | null,
  within: Element | undefined | null,
): boolean {
  const frame = composedClosest(within, '[data-window-frame]');
  const node =
    target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  const handle = composedClosest(
    node,
    '[data-window-command-menu], [data-window-command-menu-trigger]',
  );
  const owner =
    handle?.getAttribute('data-window-command-menu') ??
    handle?.getAttribute('data-window-command-menu-trigger');
  return !!owner && frame?.getAttribute('data-window-id') === owner;
}

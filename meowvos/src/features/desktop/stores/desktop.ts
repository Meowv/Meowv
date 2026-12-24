import { withWriteLock } from '@/core/storage/writeLock';
import { readStickyNoteConfig } from '@/domain/widget';
import { defaultT } from '@/i18n';
import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import type { DesktopItem, DesktopLayout, DesktopPosition, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import { DOCK_PIN_LIMIT, normalizeDockPins } from '@/domain/dock';
import { DESKTOP_LIMITS } from '@/domain/desktop';
import {
  getWidgetDefinition,
  normalizeWidgetConfig,
  normalizeWidgetSize,
} from '@/features/widgets';
import { usePreferencesStore } from '@/features/preferences';
import {
  addToFolder,
  allItems,
  cleanEmptyPages,
  cloneLayout,
  ensurePageCount,
  extractItem,
  findDuplicateByUrl,
  findItem,
  insertAt,
  locateItem,
  reorderInsideFolderList,
  reorderLayout,
  updateItemInList,
  withoutPosition,
} from '../engine/layoutEngine';
import {
  applyPageSlots,
  planPageInsertion,
  planPageReflow,
  planPageReorder,
  type PageReflow,
} from '../engine/freePlacement';
import { resolveReflow } from '../engine/reflowEngine';
import {
  getGridColumns,
  getSlotCollisions,
  resolvePageSlots,
  restoreWidgetSlots,
  withPosition,
  withVirtualTrailingPage,
} from '../engine/gridMetrics';
import { tidyPage } from '../engine/tidyEngine';
import {
  APPS_APP_ID,
  NOTES_APP,
  SETTINGS_APP_ID,
  WIDGETS_APP_ID,
  appShortcut,
  getSystemApp,
  isSystemApp,
  isSystemAppId,
  withSystemApps,
} from '@/domain/systemApps';
import { createDefaultLayout } from '../data/defaultLayout';
import type { ScopedStorage } from '@/core/storage/scopedStorage';

/**
 * 桌面状态。
 *
 * 每次变更都是**事务**：产出完整的新布局、只持久化一次、只通知一次。
 * 拖拽预览刻意不放在这里，而是组件本地状态，
 * 因此指针移动永远不会触发写入或网络请求（实施提示词 §6.1）。
 *
 * 语义沿用 `layoutStore.ts`；差异仅限技术设计要求的缺陷修复，
 * 每处都在调用点注释说明。
 */

const LOGICAL_KEY = 'layout';
/** 普通标签页仍使用 layout，不能抹掉另一标签页暂缓处理的布局。 */
const DEFERRED_LAYOUT_KEY = 'layout-deferred';
const DEFAULT_DOCK_IDS = [
  APPS_APP_ID,
  WIDGETS_APP_ID,
  'app-music',
  NOTES_APP.id,
  'app-wallpaper',
  SETTINGS_APP_ID,
];
const PERSIST_DEBOUNCE_MS = 250;

interface PersistedLayout {
  layout: DesktopLayout;
  syncedRevision?: number | null;
  pendingSync?: boolean;
  /** 暂缓记录中的布局与代号一并保存，不上传到云端。 */
  layoutSyncDeferred?: true;
  deferredLayoutId?: string;
}

type MutationReason =
  | 'sync'
  | 'add'
  | 'remove'
  | 'update'
  | 'reorder'
  | 'place'
  | 'to-folder'
  | 'from-folder'
  | 'to-page'
  | 'merge'
  | 'tidy'
  | 'rollback'
  | 'reset';

interface MutationEvent {
  reason: MutationReason;
  /** 本次变更触及的 id；同步层后续用它构造增量。 */
  itemIds: string[];
}

export const useDesktopStore = defineStore('desktop', () => {
  const settings = usePreferencesStore();
  const layout = ref<DesktopLayout>(createDefaultLayout());
  const hydrated = ref(false);
  const hasRestoredLayout = ref(false);
  const syncedRevision = ref<number | null>(null);
  const pendingSync = ref(false);
  const layoutSyncDeferred = ref(false);
  const currentPage = ref(0);
  const dockPins = shallowRef([...DEFAULT_DOCK_IDS]);
  const appOrder = shallowRef<string[]>([]);
  let savedDockPins = dockPins.value;
  let savedAppOrder = appOrder.value;
  let dockWrite: Promise<void> = Promise.resolve();
  let appOrderWrite: Promise<void> = Promise.resolve();

  /**
   * 撤销历史，仅存在于运行时。原实现会持久化它，导致载荷无上限增长；
   * 这里最多保留 10 条且从不序列化。
   */
  const snapshots = shallowRef<DesktopLayout[]>([]);

  let storage: ScopedStorage | null = null;
  let persistTimer: number | null = null;
  const listeners = new Set<(event: MutationEvent) => void>();
  const persistFailureListeners = new Set<() => void>();
  const persistError = ref<string | null>(null);
  /** 当前批量提交前的布局，用于写入失败时回滚。 */
  let previousLayout: DesktopLayout | null = null;
  let commitVersion = 0;
  /** 分区代数：切换账户时递增，用于丢弃属于旧分区的持久化结果。 */
  let scopeGeneration = 0;
  let deferredLayoutId: string | null = null;
  let deferredSavedLayout: DesktopLayout | null = null;
  let deferredWrites = Promise.resolve();
  /** 已确认处理的暂停副本，普通布局写入成功后才释放。 */
  let releaseDeferredId: string | null = null;

  // -------------------------------------------------------------------------
  // 派生状态
  // -------------------------------------------------------------------------

  /** 链接移到程序坞时保留桌面位置。应用的桌面入口与程序坞固定分别保存。 */
  const desktopLayout = computed(() => {
    const items = new Map(allItems(layout.value).map((item) => [item.id, item]));
    const hidden = new Set(dockPins.value.filter((id) => items.get(id)?.type === 'link'));
    if (!hidden.size) return layout.value;
    const pages = layout.value.pages.map((page) =>
      page.some((item) => hidden.has(item.id)) ? page.filter((item) => !hidden.has(item.id)) : page,
    );
    return { pages };
  });

  const visiblePages = computed(() => withVirtualTrailingPage(desktopLayout.value.pages));

  const totalPages = computed(() => visiblePages.value.length);

  const canRollback = computed(() => snapshots.value.length > 0);

  const flatItems = computed(() => allItems(layout.value));

  const itemCount = computed(() => flatItems.value.filter((item) => !isSystemApp(item)).length);
  const canCreateFolderByMerge = computed(() => itemCount.value < DESKTOP_LIMITS.maxItems);

  // -------------------------------------------------------------------------
  // 持久化
  // -------------------------------------------------------------------------

  function normalizeLayout(layout: DesktopLayout): DesktopLayout {
    const migrated = new Set<string>();
    function clean(items: DesktopItem[]): DesktopItem[] {
      let changed = false;
      const result = items.flatMap((original) => {
        let item = original;
        const definition = item.type === 'widget' && getWidgetDefinition(item.widgetType);
        if (definition && item.widgetConfig && 'type' in item.widgetConfig) {
          const config = normalizeWidgetConfig(item.widgetConfig, item.widgetSize);
          if (config !== item.widgetConfig) {
            item = { ...item, widgetConfig: config };
            changed = true;
          }
        }
        if (
          definition &&
          item.widgetSize &&
          definition.layout.legacySizes?.includes(item.widgetSize)
        ) {
          item = { ...item, widgetSize: normalizeWidgetSize(definition.type, item.widgetSize) };
          migrated.add(item.id);
          changed = true;
        }
        if (
          definition &&
          definition.layout.legacySizes &&
          (item.widgetConfig || definition.type === 'radio')
        ) {
          const config = normalizeWidgetConfig(
            item.widgetConfig ?? { widgetType: 'radio' },
            item.widgetSize,
          );
          if (config !== item.widgetConfig) {
            item = { ...item, widgetConfig: config };
            changed = true;
          }
        }
        if (item.type === 'widget' && item.widgetType === 'stickyNote') {
          const config = readStickyNoteConfig(item.widgetConfig, item.widgetSize);
          if (!config) {
            changed = true;
            return [];
          }
          const existing = item.widgetConfig;
          if (existing && Object.keys(existing).length === Object.keys(config).length)
            return [item];
          changed = true;
          return [{ ...item, widgetConfig: config }];
        }
        if (!item.children) return [item];
        const children = clean(item.children);
        if (children === item.children) return [item];
        changed = true;
        return [{ ...item, children }];
      });
      return changed ? result : items;
    }
    const pages = layout.pages.map((page) => {
      const items = clean(page);
      if (!items.some((item) => migrated.has(item.id))) return items;
      const columns = getGridColumns(typeof window === 'undefined' ? 0 : window.innerWidth);
      const slots = restoreWidgetSlots(items, columns, migrated);
      return items.map((item) => {
        const slot = slots.get(item.id);
        return slot && migrated.has(item.id) ? withPosition(item, slot) : item;
      });
    });
    return pages.some((page, index) => page !== layout.pages[index]) ? { pages } : layout;
  }

  function onMutation(listener: (event: MutationEvent) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function onPersistFailure(listener: () => void): () => void {
    persistFailureListeners.add(listener);
    return () => persistFailureListeners.delete(listener);
  }

  function emit(reason: MutationReason, itemIds: string[]): void {
    const event: MutationEvent = { reason, itemIds };
    for (const listener of listeners) listener(event);
  }

  async function readDeferredLayout(target: ScopedStorage): Promise<PersistedLayout | null> {
    const record = await target.getJson<PersistedLayout>(DEFERRED_LAYOUT_KEY);
    return record?.layoutSyncDeferred === true &&
      record.pendingSync === true &&
      typeof record.deferredLayoutId === 'string' &&
      record.deferredLayoutId !== '' &&
      Array.isArray(record.layout?.pages) &&
      record.layout.pages.every(Array.isArray)
      ? record
      : null;
  }

  async function readStorage(target: ScopedStorage | null): Promise<PersistedLayout | null> {
    if (!target) return null;
    const deferred = target.scope.userId ? await readDeferredLayout(target) : null;
    return deferred ?? target.getJson<PersistedLayout>(LOGICAL_KEY);
  }

  function updateDockPins(next: string[]): void {
    const previous = dockPins.value;
    if (next.length === previous.length && next.every((id, index) => id === previous[index]))
      return;
    dockPins.value = next;
    const generation = scopeGeneration;
    dockWrite = dockWrite
      .then(async () => {
        if (generation !== scopeGeneration) return;
        if (!(await settings.writeExtra('dockPins', { pins: next }))) return;
        if (generation === scopeGeneration) savedDockPins = next;
      })
      .catch(() => {
        if (dockPins.value !== next) return;
        dockPins.value = savedDockPins;
        for (const listener of persistFailureListeners) listener();
      });
  }

  function pinToDock(id: string, index = dockPins.value.length): 'full' | 'invalid' | 'pinned' {
    const known = new Set(flatItems.value.map((item) => item.id));
    const canPin = (key: string) => isSystemAppId(key) || known.has(key);
    if (!canPin(id) || !id || id.length > 128) return 'invalid';
    const pins = dockPins.value.filter(canPin);
    const oldIndex = pins.indexOf(id);
    if (oldIndex === -1 && pins.length >= DOCK_PIN_LIMIT) return 'full';
    const next = pins.filter((pin) => pin !== id);
    const position = oldIndex >= 0 && oldIndex < index ? index - 1 : index;
    next.splice(Math.max(0, position), 0, id);
    updateDockPins(next);
    return 'pinned';
  }

  function unpinFromDock(id: string): void {
    if (id === APPS_APP_ID) return;
    updateDockPins(dockPins.value.filter((pin) => pin !== id));
  }

  function saveAppOrder(ids: readonly string[]): void {
    const next = [...new Set(ids.filter(isSystemAppId))];
    const previous = appOrder.value;
    if (next.length === previous.length && next.every((id, index) => id === previous[index]))
      return;
    appOrder.value = next;
    const generation = scopeGeneration;
    appOrderWrite = appOrderWrite
      .then(async () => {
        if (generation !== scopeGeneration) return;
        if (!(await settings.writeExtra('appOrder', next))) return;
        if (generation === scopeGeneration) savedAppOrder = next;
      })
      .catch(() => {
        if (appOrder.value !== next) return;
        appOrder.value = savedAppOrder;
        for (const listener of persistFailureListeners) listener();
      });
  }

  function restorePinsAndOrder(target: ScopedStorage | null) {
    const pins = target ? settings.readExtra<{ pins: string[] }>('dockPins')?.pins : undefined;
    const next = normalizeDockPins(
      (pins ?? DEFAULT_DOCK_IDS).filter(
        (id) =>
          !id.startsWith('app-') ||
          isSystemAppId(id) ||
          flatItems.value.some((item) => item.id === id),
      ),
    );
    dockPins.value = next;
    savedDockPins = next;
    const order = target ? settings.readExtra<string[]>('appOrder') : undefined;
    appOrder.value = [...new Set(order?.filter(isSystemAppId) ?? [])];
    savedAppOrder = appOrder.value;
  }

  function applySyncedShortcuts(target: ScopedStorage) {
    // 用户刚刚拖动的顺序优先于尚未完成的刷新。
    if (storage !== target || dockPins.value !== savedDockPins || appOrder.value !== savedAppOrder)
      return;
    restorePinsAndOrder(target);
  }

  function restoreStorage(target: ScopedStorage | null, persisted: PersistedLayout | null): void {
    scopeGeneration += 1;
    storage = target;
    const fallback = createDefaultLayout();
    const saved = persisted?.layout;
    hasRestoredLayout.value =
      !!saved && Array.isArray(saved.pages) && saved.pages.every(Array.isArray);
    const restored =
      saved && hasRestoredLayout.value
        ? { pages: saved.pages.length > 0 ? saved.pages : [[]] }
        : fallback;
    const normalized = normalizeLayout(restored);
    layout.value = withSystemApps(normalized);
    restorePinsAndOrder(target);
    // 有暂停标记却读不到对应桌面时，不允许把内置默认桌面当成待上传草稿。
    const lostDeferredLayout = persisted?.layoutSyncDeferred === true && !hasRestoredLayout.value;
    const storedRevision = lostDeferredLayout ? null : persisted?.syncedRevision;
    syncedRevision.value =
      typeof storedRevision === 'number' &&
      Number.isSafeInteger(storedRevision) &&
      storedRevision >= 0
        ? storedRevision
        : null;
    pendingSync.value = !lostDeferredLayout && persisted?.pendingSync === true;
    layoutSyncDeferred.value =
      !!target?.scope.userId &&
      hasRestoredLayout.value &&
      pendingSync.value &&
      persisted?.layoutSyncDeferred === true;
    deferredLayoutId =
      layoutSyncDeferred.value && typeof persisted?.deferredLayoutId === 'string'
        ? persisted.deferredLayoutId
        : null;
    deferredSavedLayout = deferredLayoutId && normalized === restored ? layout.value : null;
    releaseDeferredId = null;
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    commitVersion++;
    snapshots.value = [];
    currentPage.value = clampPage(
      (target ? settings.readExtra<number>('currentPage') : undefined) ?? 0,
    );
    previousLayout = null;
    persistError.value = null;
    hydrated.value = true;
    if (target && saved && normalized !== restored) schedulePersist();
  }

  function setLayoutSyncDeferred(deferred: boolean): void {
    if (deferred === layoutSyncDeferred.value) return;
    layoutSyncDeferred.value = deferred;
    if (deferred) {
      releaseDeferredId = null;
    } else {
      releaseDeferredId = deferredLayoutId;
      deferredLayoutId = null;
      deferredSavedLayout = null;
    }
    commitVersion++;
    schedulePersist();
  }

  /** 当前标签页比较的是自己保存或加载过的草稿，不覆盖其他页更新过的草稿。 */
  async function deferredDraftChanged(): Promise<boolean> {
    const target = storage;
    const scope = scopeGeneration;
    if (!target || !layoutSyncDeferred.value) return false;
    await deferredWrites;
    const existing = await readDeferredLayout(target);
    return scope !== scopeGeneration || (existing?.deferredLayoutId ?? null) !== deferredLayoutId;
  }

  function acknowledgeSync(revision: number, saved: DesktopLayout): void {
    syncedRevision.value = revision;
    if (layout.value === saved) pendingSync.value = false;
    schedulePersist();
  }

  function schedulePersist(): void {
    if (persistTimer !== null) clearTimeout(persistTimer);
    const version = commitVersion;
    const scope = scopeGeneration;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      void flush().catch((error: unknown) => {
        // 更新的提交或新的分区已安排了自己的写入；最终结果由它决定。
        if (scope !== scopeGeneration || version !== commitVersion) return;
        const rollback = previousLayout;
        previousLayout = null;
        if (rollback) {
          layout.value = rollback;
          setCurrentPage(currentPage.value);
        }
        persistError.value = error instanceof Error ? error.message : String(error);
        for (const listener of persistFailureListeners) listener();
      });
    }, PERSIST_DEBOUNCE_MS) as unknown as number;
  }

  /** 立即写入。页面隐藏和显式导出前调用。 */
  async function flush(): Promise<void> {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    const target = storage;
    if (!target) return;

    const scope = scopeGeneration;
    const version = commitVersion;
    const pending = layoutSyncDeferred.value;
    const release = releaseDeferredId;
    const current = () => scope === scopeGeneration && version === commitVersion;
    const payload: PersistedLayout = {
      layout: layout.value,
      syncedRevision: syncedRevision.value,
      pendingSync: pendingSync.value,
    };

    async function writeDeferred(target: ScopedStorage): Promise<void> {
      const existing = await readDeferredLayout(target);
      if (!current()) return;
      const persistedId = existing?.deferredLayoutId ?? null;
      if (persistedId !== deferredLayoutId) {
        throw new Error('Another tab changed the deferred layout.');
      }
      if (existing && deferredSavedLayout === payload.layout) return;
      const id = nextId('defer');
      await target.setJson(DEFERRED_LAYOUT_KEY, {
        ...payload,
        layoutSyncDeferred: true,
        deferredLayoutId: id,
      });
      if (scope !== scopeGeneration) return;
      if (layoutSyncDeferred.value) {
        deferredLayoutId = id;
        deferredSavedLayout = payload.layout;
      } else if (releaseDeferredId === persistedId) releaseDeferredId = id;
    }

    const lock = target.keyOf(DEFERRED_LAYOUT_KEY);
    const layoutWrite = pending
      ? deferredWrites.then(() => withWriteLock(lock, () => writeDeferred(target)))
      : target.setJson(LOGICAL_KEY, payload);
    if (pending) deferredWrites = layoutWrite.catch(() => {});
    await Promise.all([layoutWrite, dockWrite, appOrderWrite]);
    // 写入期间切换分区或产生了新提交时，这些标记属于新状态，不能被本次写入清理。
    if (!current()) return;
    if (!pending && release) {
      await withWriteLock(lock, async () => {
        const existing = await target.getJson<PersistedLayout>(DEFERRED_LAYOUT_KEY);
        if (current() && existing?.deferredLayoutId === release)
          await target.remove(DEFERRED_LAYOUT_KEY);
      });
      if (!current()) return;
      releaseDeferredId = null;
    }
    previousLayout = null;
    persistError.value = null;
  }

  // -------------------------------------------------------------------------
  // 内部辅助
  // -------------------------------------------------------------------------

  /** 按原实现 `sanitizeWidgetConfig` 的方式规范化组件配置。 */
  function sanitizeItem(item: DesktopItem): DesktopItem {
    if (item.type !== 'widget' || !item.widgetConfig) return item;
    const widgetConfig = normalizeWidgetConfig(item.widgetConfig, item.widgetSize);
    return widgetConfig === item.widgetConfig ? item : { ...item, widgetConfig };
  }

  function commit(next: DesktopLayout, reason: MutationReason, itemIds: string[] = []): void {
    if (previousLayout === null) previousLayout = layout.value;
    commitVersion += 1;
    layout.value = withSystemApps(normalizeLayout(next));
    setCurrentPage(currentPage.value);
    if (reason !== 'sync') pendingSync.value = true;
    schedulePersist();
    emit(reason, itemIds);
  }

  function nextId(prefix: string): string {
    const suffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return `${prefix}-${suffix}`;
  }

  // -------------------------------------------------------------------------
  // 快照
  // -------------------------------------------------------------------------

  /** 捕获当前布局用于回滚，只保留最新 10 条。 */
  function saveSnapshot(value: DesktopLayout = layout.value): void {
    const snapshot = cloneLayout(value);
    snapshots.value = [...snapshots.value, snapshot].slice(-DESKTOP_LIMITS.maxSnapshots);
  }

  /** 恢复最新快照；没有可恢复内容时返回 false。 */
  function rollback(): boolean {
    const list = [...snapshots.value];
    const previous = list.pop();
    if (!previous) return false;
    snapshots.value = list;
    commit(cloneLayout(previous), 'rollback');
    return true;
  }

  // -------------------------------------------------------------------------
  // 增删改查
  // -------------------------------------------------------------------------

  /** 查找 URL 相同的现有链接，用于“已在桌面上”的提示。 */
  function checkDuplicate(url: string, parentFolderId?: string): DesktopItem | null {
    return findDuplicateByUrl(layout.value, url, parentFolderId);
  }

  /**
   * 添加项。URL 已存在时返回冲突项，成功时返回 null。
   *
   * 原实现返回重复项，让调用方提供“改为打开它”；
   * 新增对话框依赖该契约，因此予以保留。
   */
  function addItem(
    item: DesktopItem,
    pageIndex?: number,
    parentFolderId?: string,
    index?: number,
  ): DesktopItem | null {
    if (item.url) {
      const duplicate = findDuplicateByUrl(layout.value, item.url, parentFolderId);
      if (duplicate) return duplicate;
    }

    const safe = sanitizeItem(item);

    if (parentFolderId) {
      commit(addToFolder(layout.value, parentFolderId, safe), 'add', [safe.id]);
      return null;
    }

    const targetPage = pageIndex ?? Math.max(0, layout.value.pages.length - 1);
    const pages = ensurePageCount(layout.value.pages, targetPage);
    const page = pages[targetPage]!;
    pages[targetPage] = insertAt(page, index ?? page.length, safe);

    commit({ pages }, 'add', [safe.id]);
    return null;
  }

  function canAddToPage(pageIndex: number): boolean {
    return (
      Number.isInteger(pageIndex) &&
      pageIndex >= 0 &&
      pageIndex < DESKTOP_LIMITS.maxPages &&
      itemCount.value < DESKTOP_LIMITS.maxItems
    );
  }

  function createFolder(title: string, pageIndex: number, index?: number): DesktopItem | null {
    if (!canAddToPage(pageIndex)) return null;
    const folder: DesktopItem = { id: nextId('folder'), type: 'folder', title, children: [] };
    addItem(folder, pageIndex, undefined, index);
    return folder;
  }

  /** 向页面添加组件。id 沿用原实现的 `widget-${type}-${timestamp}` 形式。 */
  function addWidget(
    widgetType: WidgetType,
    widgetSize: WidgetSize,
    config: WidgetConfig,
    pageIndex = layout.value.pages.length - 1,
    placement?: string | { position: DesktopPosition; columns: number },
  ): boolean {
    if (
      !canAddToPage(pageIndex) ||
      (widgetType === 'stickyNote' && !readStickyNoteConfig(config, widgetSize))
    )
      return false;

    const beforeId = typeof placement === 'string' ? placement : undefined;
    const page = layout.value.pages[pageIndex] ?? [];
    const index =
      beforeId === undefined ? page.length : page.findIndex((item) => item.id === beforeId);
    if (index < 0) return false;

    const item = sanitizeItem({
      id: nextId(`widget-${widgetType}`),
      type: 'widget',
      title: widgetType.charAt(0).toUpperCase() + widgetType.slice(1),
      widgetType,
      widgetSize,
      widgetConfig: config,
    });
    if (placement && typeof placement !== 'string') {
      const { position, columns } = placement;
      const plan = planPageInsertion(desktopLayout.value, item, pageIndex, position, columns);
      const placed = applyPageSlots(plan);
      if (!plan.result.valid || placed === plan.layout) return false;
      commitVisiblePage(pageIndex, placed.pages[pageIndex]!, columns, 'add', plan.result.movedIds);
      return true;
    }
    const pages = ensurePageCount(layout.value.pages, pageIndex);
    pages[pageIndex] = insertAt(page, index, item);
    commit({ pages }, 'add', [item.id]);
    return true;
  }

  function addAppShortcut(
    id: string,
    pageIndex = currentPage.value,
    position?: DesktopPosition,
  ): boolean {
    const app = getSystemApp(id);
    if (
      !app ||
      !Number.isInteger(pageIndex) ||
      pageIndex < 0 ||
      pageIndex >= DESKTOP_LIMITS.maxPages ||
      findItem(layout.value, id)
    )
      return false;
    saveSnapshot();
    addItem({ ...appShortcut(app), ...(position && { position }) }, pageIndex);
    return true;
  }

  function removeItem(id: string): void {
    if (!isSystemAppId(id) && findItem(layout.value, id)?.type === 'app') return;
    const extracted = extractItem(layout.value, id);
    if (!extracted.removed) return;
    commit(extracted.layout, 'remove', [id]);
  }

  function updateItem(id: string, updates: Partial<DesktopItem>): void {
    if (isSystemAppId(id)) return;
    const current = findItem(layout.value, id);
    if (current?.widgetType === 'stickyNote') {
      const updated = { ...current, ...updates };
      if (!readStickyNoteConfig(updated.widgetConfig, updated.widgetSize)) return;
    }
    const apply = (list: DesktopItem[]): DesktopItem[] =>
      updateItemInList(list, id, updates).map((item) =>
        item.id === id ? sanitizeItem(item) : item,
      );

    const pages = layout.value.pages.map((page) => apply(page));
    commit({ pages }, 'update', [id]);
  }

  /** 只更新组件配置，并与现有值合并。 */
  function updateWidgetConfig(id: string, config: Partial<WidgetConfig>): void {
    const item = findItem(layout.value, id);
    if (!item || item.type !== 'widget') return;

    const merged = { ...item.widgetConfig, ...config } as WidgetConfig;
    updateItem(id, { widgetConfig: merged });
  }

  function reorder(sourceId: string, targetId: string, columns?: number): void {
    if (columns) {
      const source = locateItem(layout.value, sourceId);
      const target = locateItem(layout.value, targetId);
      if (
        source &&
        target &&
        !source.parentFolderId &&
        !target.parentFolderId &&
        source.pageIndex === target.pageIndex
      ) {
        const plan = planPageReorder(
          desktopLayout.value,
          source.pageIndex,
          sourceId,
          targetId,
          columns,
        );
        if (plan) applyReflow(plan, 'reorder');
        return;
      }
    }
    const next = reorderLayout(layout.value, sourceId, targetId);
    if (next !== layout.value) commit(next, 'reorder', [sourceId, targetId]);
  }

  function placeOnPage(
    id: string,
    pageIndex: number,
    position: DesktopPosition,
    columns: number,
  ): void {
    applyReflow(planPageReflow(desktopLayout.value, pageIndex, id, position, columns));
  }

  function applyReflow(plan: PageReflow, reason: 'place' | 'reorder' = 'place'): boolean {
    if (plan.layout !== desktopLayout.value || !plan.result.valid) return false;
    const next = applyPageSlots(plan);
    if (next === plan.layout) return false;
    commitVisiblePage(
      plan.pageIndex,
      next.pages[plan.pageIndex]!,
      plan.columns,
      reason,
      plan.result.movedIds,
    );
    return true;
  }

  /** 整理当前页，只有位置发生变化时才写入历史。 */
  function tidyLayout(pageIndex: number, columns: number): boolean {
    const page = desktopLayout.value.pages[pageIndex];
    if (!page) return false;
    const tidied = tidyPage(page, columns);
    const changed = tidied.filter((item, index) => item !== page[index]);
    if (!changed.length) return false;
    commitVisiblePage(
      pageIndex,
      tidied,
      columns,
      'tidy',
      changed.map((item) => item.id),
    );
    return true;
  }

  function commitVisiblePage(
    pageIndex: number,
    page: DesktopItem[],
    columns: number,
    reason: MutationReason,
    ids: string[],
  ): void {
    const pages = ensurePageCount(layout.value.pages, pageIndex);
    const updated = new Map(page.map((item) => [item.id, item]));
    const previous = pages[pageIndex]!;
    const hasHiddenPosition = previous.some((item) => !updated.has(item.id) && item.position);
    const slots = hasHiddenPosition ? resolvePageSlots(page, columns) : null;
    const merged = previous.map((item) => {
      const visible = updated.get(item.id);
      if (visible) {
        updated.delete(item.id);
        return visible;
      }
      // 原格子已被占用时，应用移回桌面后自动找空位。
      if (
        slots &&
        item.position &&
        getSlotCollisions({ ...item.position, cols: 1, rows: 1 }, slots).length
      )
        return withoutPosition(item);
      return item;
    });
    pages[pageIndex] = [...merged, ...updated.values()];
    saveSnapshot();
    commit({ pages }, reason, ids);
  }

  /** 把项移入已有文件夹。与原实现一致，拒绝组件和文件夹。 */
  function moveToFolder(sourceId: string, folderId: string): boolean {
    if (sourceId === folderId) return false;

    const source = findItem(layout.value, sourceId);
    if (!source || isSystemApp(source) || source.type === 'widget' || source.type === 'folder')
      return false;

    const folder = findItem(layout.value, folderId);
    if (!folder || folder.type !== 'folder') return false;

    // 已是直接子项：抽出会使文件夹剩 ≤1 个子项而折叠，
    // 再向已不存在的文件夹添加会静默丢项。
    // 这是原实现的数据丢失路径，这里改为无操作。
    if (folder.children?.some((child) => child.id === sourceId)) return false;

    const extracted = extractItem(layout.value, sourceId);
    if (!extracted.removed) return false;

    // 抽出过程中源文件夹自身可能已折叠（若源项是其同级项的唯一陪伴）。
    // 尚未写入任何内容，直接中止。
    if (!findItem(extracted.layout, folderId)) return false;

    const withChild = addToFolder(extracted.layout, folderId, withoutPosition(extracted.removed));
    commit({ pages: cleanEmptyPages(withChild.pages) }, 'to-folder', [sourceId, folderId]);
    return true;
  }

  /** 把项移到指定页面，可指定索引。 */
  function canMoveToPage(pageIndex: number): boolean {
    return Number.isInteger(pageIndex) && pageIndex >= 0 && pageIndex < DESKTOP_LIMITS.maxPages;
  }

  function moveToPage(sourceId: string, pageIndex: number, insertIndex?: number): void {
    if (!canMoveToPage(pageIndex)) return;
    const extracted = extractItem(layout.value, sourceId);
    if (!extracted.removed) return;

    const pages = ensurePageCount(extracted.layout.pages, pageIndex);
    const page = pages[pageIndex] ?? [];
    const item = withoutPosition(extracted.removed);
    pages[pageIndex] =
      insertIndex === undefined ? [...page, item] : insertAt(page, insertIndex, item);

    commit({ pages: cleanEmptyPages(pages) }, 'to-page', [sourceId]);
  }

  /**
   * 跨页拖放的原子落位：移到目标页并落到指定格子，其余项按同一套让位规则重排。
   *
   * `moveToPage` 只追加到末尾且清空 position，无法表达「拖到第 2 页第 3 列」。
   * 这里是单次事务：源页移除、目标页插入与让位、清理空页、只提交一次。
   */
  function moveToPageAtPosition(
    sourceId: string,
    pageIndex: number,
    position: DesktopPosition,
    columns: number,
  ): boolean {
    if (!canMoveToPage(pageIndex)) return false;
    const location = locateItem(layout.value, sourceId);
    if (!location || location.parentFolderId || location.pageIndex === pageIndex) return false;

    const extracted = extractItem(layout.value, sourceId);
    if (!extracted.removed) return false;

    const pages = ensurePageCount(extracted.layout.pages, pageIndex);
    const targetPage = [...(pages[pageIndex] ?? []), withoutPosition(extracted.removed)];
    const result = resolveReflow({
      slots: resolvePageSlots(targetPage, columns),
      sourceId,
      position,
      columns,
    });
    if (!result.valid) return false;

    pages[pageIndex] = targetPage.map((item) => {
      const slot = result.slots.get(item.id);
      return slot ? withPosition(item, slot) : item;
    });
    // 跨页拖拽是独立事务：自己留快照，撤销一次即回到原页与原布局。
    saveSnapshot();
    commit({ pages: cleanEmptyPages(pages) }, 'to-page', [sourceId]);
    return true;
  }

  function reorderInsideFolder(folderId: string, sourceId: string, targetId: string): void {
    if (sourceId === targetId) return;
    const pages = layout.value.pages.map((page) =>
      reorderInsideFolderList(page, folderId, sourceId, targetId),
    );
    commit({ pages }, 'reorder', [sourceId, targetId]);
  }

  /** 把项从文件夹抽出到页面。 */
  function moveOutOfFolder(sourceId: string, folderId: string, pageIndex?: number): void {
    const folder = findItem(layout.value, folderId);
    if (!folder?.children?.some((child) => child.id === sourceId)) return;

    const extracted = extractItem(layout.value, sourceId);
    if (!extracted.removed) return;

    const targetPage = Math.max(0, pageIndex ?? extracted.layout.pages.length - 1);
    const pages = ensurePageCount(extracted.layout.pages, targetPage);
    pages[targetPage] = [...pages[targetPage]!, withoutPosition(extracted.removed)];

    commit({ pages: cleanEmptyPages(pages) }, 'from-folder', [sourceId, folderId]);
  }

  /**
   * 把两个项合并到目标的桌面位置，抽出源项时沿用文件夹折叠规则。
   *
   * 原实现把子项命名为 `[target, source]`，即被悬停的项在前。
   * 保留该顺序，因为它决定文件夹封面显示的图标。
   */
  function mergeToNewFolder(sourceId: string, targetId: string): boolean {
    if (sourceId === targetId) return false;

    const sourceItem = flatItems.value.find((item) => item.id === sourceId);
    const targetItem = flatItems.value.find((item) => item.id === targetId);
    if (!sourceItem || !targetItem || isSystemApp(sourceItem) || isSystemApp(targetItem))
      return false;
    if (sourceItem.type === 'widget' || targetItem.type === 'widget') return false;
    if (sourceItem.type === 'folder' || targetItem.type === 'folder') return false;

    const extractedSource = extractItem(layout.value, sourceId);
    if (!extractedSource.removed) return false;
    const { layout: remaining, removed: source } = extractedSource;

    // 源项移除后才定位目标，直接替换目标槽位可保留页面和相邻项的顺序。
    const target = locateItem(remaining, targetId);
    if (!target || target.parentFolderId !== undefined) return false;

    const folder: DesktopItem = {
      id: nextId('folder'),
      type: 'folder',
      title: targetItem.title || source.title || defaultT('desktop.newFolder'),
      children: [withoutPosition(targetItem), withoutPosition(source)],
      ...(targetItem.position ? { position: targetItem.position } : {}),
    };

    const pages = [...remaining.pages];
    const page = [...pages[target.pageIndex]!];
    page[target.index] = folder;
    pages[target.pageIndex] = page;

    const next = { pages };
    // 源文件夹折叠时，须按合并后的实际数量判断是否超限。
    if (
      !canCreateFolderByMerge.value &&
      allItems(next).filter((item) => !isSystemApp(item)).length > DESKTOP_LIMITS.maxItems
    )
      return false;

    commit(next, 'merge', [sourceId, targetId, folder.id]);
    return true;
  }

  // -------------------------------------------------------------------------
  // 导航
  // -------------------------------------------------------------------------

  function clampPage(page: number): number {
    return Number.isSafeInteger(page) ? Math.max(0, Math.min(page, totalPages.value - 1)) : 0;
  }

  function setCurrentPage(page: number): void {
    const clamped = clampPage(page);
    if (clamped === currentPage.value) return;
    currentPage.value = clamped;
    // 立即保存，避免刷新或同步布局时丢失。
    void settings.writeExtra('currentPage', clamped).catch(() => {});
  }

  /** 整体替换布局，如导入备份或拉取云端副本后。 */
  function replaceLayout(next: DesktopLayout, reason: MutationReason = 'reset'): void {
    saveSnapshot();
    if (reason !== 'sync') setCurrentPage(0);
    commit({ pages: next.pages.length > 0 ? next.pages : [[]] }, reason, []);
  }

  return {
    // 状态
    layout,
    desktopLayout,
    hydrated,
    hasRestoredLayout,
    persistError,
    syncedRevision,
    pendingSync,
    layoutSyncDeferred,
    currentPage,
    // 派生
    visiblePages,
    totalPages,
    canRollback,
    flatItems,
    itemCount,
    canCreateFolderByMerge,
    // 生命周期
    readStorage,
    restoreStorage,
    applySyncedShortcuts,
    dockPins,
    appOrder,
    saveAppOrder,
    pinToDock,
    unpinFromDock,
    acknowledgeSync,
    setLayoutSyncDeferred,
    deferredDraftChanged,
    flush,
    onMutation,
    onPersistFailure,
    // 快照
    saveSnapshot,
    rollback,
    // 增删改查
    checkDuplicate,
    addItem,
    addAppShortcut,
    canAddToPage,
    createFolder,
    addWidget,
    removeItem,
    updateItem,
    updateWidgetConfig,
    reorder,
    placeOnPage,
    applyReflow,
    tidyLayout,
    moveToFolder,
    canMoveToPage,
    moveToPage,
    moveToPageAtPosition,
    reorderInsideFolder,
    moveOutOfFolder,
    mergeToNewFolder,
    replaceLayout,
    // 导航
    setCurrentPage,
  };
});

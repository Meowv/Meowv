<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useWindowsStore } from '@/app/windows/windows';
import type { WindowGateway } from '@/contracts/windows';
import { WALLPAPER_APP } from '@/domain/systemApps';
import { defaultT as t } from '@/i18n';
import type { WallpaperContent, WallpaperDevice } from '@/domain/wallpaper';
import { WALLPAPER_INTERVALS } from '@/domain/wallpaper';
import { UiIcon, type UiIconName } from '@/shared/icons';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import MeowvOSSelect from '@/shared/ui/MeowvOSSelect.vue';
import MeowvOSMultiSelect from '@/shared/ui/MeowvOSMultiSelect.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';
import { confirmToast, showToast } from '@/shared/composables/useToast';
import { useWindowCommands } from '@/shared/windows/commands';
import { clampWindowRect, type Viewport } from '@/shared/windows/geometry';
import { wallpaperRepository } from './catalog/repository';
import type { WallpaperCategory, WallpaperCursor, WallpaperItem } from './catalog/types';
import { catalogMedia } from './catalog/mediaSources';
import WallpaperThumbnail from './components/WallpaperThumbnail.vue';
import WallpaperEffects from './components/WallpaperEffects.vue';
import { catalogSource, useWallpaperStore, wallpaperError } from './runtime/store';
import { selectedWallpaper } from './detailSelection';
import { wallpaperMetadata, wallpaperTitle as title } from './labels';
import { useWallpaperPlayback } from './runtime/useWallpaperPlayback';

type View = WallpaperDevice | 'favorites' | 'history' | 'preferences';
const props = defineProps<{ windows?: WindowGateway }>();
const root = useTemplateRef<HTMLElement>('root');
const {
  state: sidebarState,
  sidebarVisible,
  drawerVisible,
  sidebarId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'wallpaper', root, narrowWidth: 600, menu: t });
const wallpaper = useWallpaperStore();
const systemWindows = useWindowsStore();
const navGroups: readonly (readonly View[])[] = [
  ['desktop', 'mobile'],
  ['favorites', 'history', 'preferences'],
];
const navIcons: Record<View, UiIconName> = {
  desktop: 'system',
  mobile: 'smartphone',
  favorites: 'star',
  history: 'restore',
  preferences: 'settings',
};
const view = ref<View>('desktop');
const type = ref<WallpaperContent>('dynamic');
const categoryId = ref<number | null>(null);
const search = ref('');
const results = shallowRef<WallpaperItem[]>([]);
const categories = ref<WallpaperCategory[]>([]);
const randomCategories = ref<WallpaperCategory[]>([]);
const cursor = ref<WallpaperCursor | null>(null);
const queryBusy = ref(false);
const queryError = ref(false);
const failedAppend = ref(false);
const retry = ref(0);
const scrollList = ref<HTMLElement>();
const pageEnd = ref<HTMLElement>();
let queryController = new AbortController();

const browsing = computed(() => view.value === 'desktop' || view.value === 'mobile');
const app = computed(() => wallpaper.state.config.desktop.app);
const managing = computed(() => wallpaper.state.config.desktop.manager === 'app');
const videoPreview = useWallpaperPlayback(() => 'visible').canPlay;
const previewsPaused = computed(
  () =>
    !videoPreview.value ||
    (systemWindows.visible.length > 0 && systemWindows.visible.at(-1)?.id !== 'wallpaper'),
);
const items = computed<WallpaperItem[]>(() => {
  if (view.value === 'favorites') return wallpaper.state.favorites;
  if (view.value === 'history')
    return [...wallpaper.state.history].reverse().map((source) => ({
      id: source.wallpaperId,
      title: source.title ?? null,
      deviceType: source.device,
      contentType: source.mediaType === 'video' ? 'dynamic' : 'static',
      coverUrl: source.mediaType === 'image' ? source.url : (source.posterUrl ?? null),
      previewVideoUrl: source.mediaType === 'video' ? source.url : null,
      tags: [],
      author: null,
      width: null,
      height: null,
      durationSeconds: null,
      remoteCreatedAt: null,
    }));
  return results.value;
});
const favoriteIds = computed(() => new Set(wallpaper.state.favorites.map((item) => item.id)));
const mediaById = computed(() => new Map(items.value.map((item) => [item.id, catalogMedia(item)])));
const randomCategoryOptions = computed(() =>
  randomCategories.value.map((category) => ({
    value: category.id,
    label:
      t('wallpaper.' + category.deviceType) +
      ' · ' +
      t('wallpaper.' + category.contentType) +
      ' · ' +
      category.name,
  })),
);

function setView(next: View) {
  closeDrawer();
  if (view.value === next) return;
  categoryId.value = null;
  view.value = next;
}
useWindowCommands(() =>
  navGroups.flat().map((option) => ({
    id: 'view.wallpaper.' + option,
    section: 'view' as const,
    label: t('wallpaper.' + option),
    icon: navIcons[option],
    checked: view.value === option,
    radio: true,
    invoke: () => setView(option),
  })),
);

function setType(next: WallpaperContent) {
  categoryId.value = null;
  type.value = next;
}
async function loadPage(append: boolean, signal = queryController.signal) {
  if (view.value !== 'desktop' && view.value !== 'mobile') return;
  const device = view.value;
  const content = type.value;
  queryBusy.value = true;
  queryError.value = false;
  failedAppend.value = false;
  try {
    if (!append) categories.value = await wallpaperRepository.categories(device, content, signal);
    signal.throwIfAborted();
    const page = await wallpaperRepository.query(
      {
        device,
        content,
        categoryId: categoryId.value,
        keyword: search.value.trim(),
        cursor: append && cursor.value ? { ...cursor.value } : null,
        pageSize: 36,
      },
      signal,
    );
    signal.throwIfAborted();
    results.value = append
      ? [
          ...results.value,
          ...page.items.filter(
            (item) => !results.value.some((existing) => existing.id === item.id),
          ),
        ]
      : page.items;
    cursor.value = page.nextCursor;
  } catch {
    if (!signal.aborted) {
      failedAppend.value = append;
      queryError.value = true;
    }
  } finally {
    if (!signal.aborted) queryBusy.value = false;
  }
}
watch(
  [view, type, categoryId, search, retry],
  ([nextView, nextType, nextCategory, term], previous, onCleanup) => {
    queryController.abort();
    queryController = new AbortController();
    const signal = queryController.signal;
    queryBusy.value = browsing.value;
    queryError.value = false;
    if (!browsing.value) return;
    if (nextView !== previous?.[0] || nextType !== previous?.[1]) categories.value = [];
    const sameFilters =
      nextView === previous?.[0] && nextType === previous?.[1] && nextCategory === previous?.[2];
    if (!sameFilters) {
      results.value = [];
      if (scrollList.value) scrollList.value.scrollTop = 0;
    }
    cursor.value = null;
    if (sameFilters && term !== previous[3]) {
      const debounce = setTimeout(() => void loadPage(false, signal), 180);
      onCleanup(() => clearTimeout(debounce));
    } else void loadPage(false, signal);
  },
  { immediate: true },
);

watch(
  [
    view,
    () => app.value.preferences.random.scope,
    () => app.value.preferences.random.devices.join(),
    () => app.value.preferences.random.content,
  ],
  async ([nextView, scope], _, onCleanup) => {
    if (nextView !== 'preferences' || scope !== 'categories') return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const { devices, content } = app.value.preferences.random;
    const searches = devices.flatMap((device) =>
      (content === 'all' ? (['static', 'dynamic'] as const) : [content]).map((type) =>
        wallpaperRepository.categories(device, type, controller.signal),
      ),
    );
    const lists = await Promise.allSettled(searches);
    if (controller.signal.aborted) return;
    randomCategories.value = [
      ...new Map(
        lists
          .flatMap((list) => (list.status === 'fulfilled' ? list.value : []))
          .map((category) => [category.id, category]),
      ).values(),
    ];
    if (lists.every((list) => list.status === 'rejected'))
      showToast(t('wallpaper.catalogError'), { kind: 'warning', key: 'wallpaper-categories' });
  },
);

async function perform(operation: Promise<boolean>, notify = false) {
  try {
    const result = await operation;
    if (result && notify) showToast(t('wallpaper.applied'), { kind: 'success', key: 'wallpaper' });
    return result;
  } catch (error) {
    showToast(wallpaperError(error), { kind: 'error', key: 'wallpaper' });
    return false;
  }
}
function selectMode(mode: 'fixed' | 'random') {
  void perform(
    wallpaper.updateAppPreferences((options) => {
      options.mode = mode;
    }),
  );
}
function detailRect(viewport: Viewport, maximized: boolean) {
  const minimum = { width: 480, height: 360 };
  return clampWindowRect(
    maximized
      ? {
          x: viewport.width * 0.18,
          y: viewport.height * 0.08,
          width: viewport.width * 0.64,
          height: viewport.height * 0.84,
        }
      : {
          x: viewport.width * 0.3,
          y: viewport.height * 0.18,
          width: Math.min(760, viewport.width * 0.7),
          height: Math.min(620, viewport.height * 0.72),
        },
    viewport,
    minimum,
  );
}

function showDetail(item: WallpaperItem) {
  if (!props.windows) return;
  selectedWallpaper.value = item;
  const maximized = !!systemWindows.get('wallpaper')?.fullscreen;
  const minimum = { width: 480, height: 360 };
  props.windows.openWindow(
    'wallpaper-detail',
    title(item),
    {
      aboveDock: true,
      minimum,
      initialRect: (viewport) => detailRect(viewport, maximized),
    },
    String(item.id),
    {
      modal: false,
      stageKey: WALLPAPER_APP.id,
      stageManaged: true,
      stageLocked: true,
      parentId: 'wallpaper',
    },
  );
}
watch(
  () => systemWindows.get('wallpaper')?.fullscreen,
  (maximized) => {
    const detailWindow = systemWindows.get('wallpaper-detail');
    if (!detailWindow) return;
    systemWindows.setRect(
      'wallpaper-detail',
      detailRect(systemWindows.placementViewport(detailWindow.placement), !!maximized),
    );
  },
);

function loadMore() {
  if (browsing.value && cursor.value && !queryBusy.value) void loadPage(true);
}
watch(
  [scrollList, pageEnd, cursor, queryBusy, queryError],
  ([root, marker, next, busy, error], _, onCleanup) => {
    if (!root || !marker || !next || busy || error || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && cursor.value === next) loadMore();
      },
      { root, rootMargin: '0px 0px 120px' },
    );
    observer.observe(marker);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);

function retryQuery() {
  if (failedAppend.value) loadMore();
  else retry.value++;
}

async function clearHistory() {
  const scope = wallpaper.scopeVersion;
  if (
    !(await confirmToast({
      message: t('wallpaper.clearHistoryConfirm'),
      confirmLabel: t('wallpaper.clearHistory'),
      key: 'confirm:wallpaper-clear',
    }))
  )
    return;
  if (wallpaper.scopeVersion === scope) void perform(wallpaper.clearHistory());
}

function isCurrent(item: WallpaperItem): boolean {
  const source = wallpaper.active.source;
  return source.kind === 'catalog' && source.wallpaperId === item.id;
}
onBeforeUnmount(() => {
  wallpaper.previewEffects('app');
  queryController.abort();
});
</script>

<template>
  <div
    ref="root"
    class="desktop-split"
    data-wallpaper-window
    :data-sidebar="sidebarVisible"
    :data-narrow="sidebarState.narrow ? '' : undefined"
  >
    <div class="desktop-split-columns wallpaper-app-layout desktop-split-columns--collapsible">
      <button
        v-if="drawerVisible"
        type="button"
        class="desktop-sidebar-backdrop"
        :aria-label="t('common.hideSidebar')"
        @click="closeDrawer"
      />
      <aside
        v-show="sidebarVisible"
        v-reveal-scrollbar
        :id="sidebarId"
        class="desktop-sidebar desktop-app-scroll"
        :aria-label="t('common.sidebar')"
        :inert="sidebarVisible ? undefined : true"
      >
        <nav class="desktop-nav" :aria-label="t('wallpaper.title')">
          <template v-for="(group, groupIndex) in navGroups" :key="groupIndex">
            <div v-if="groupIndex" class="wallpaper-nav-divider" aria-hidden="true" />
            <DesktopSidebarItem
              v-for="option in group"
              :key="option"
              :selected="option === view"
              @click="setView(option)"
            >
              <UiIcon :name="navIcons[option]" :size="18" />
              <span>{{ t('wallpaper.' + option) }}</span>
            </DesktopSidebarItem>
          </template>
        </nav>
      </aside>

      <div class="desktop-split-main wallpaper-main flex min-h-0 min-w-0 flex-col gap-3">
        <div v-if="browsing" class="wallpaper-toolbar flex flex-wrap items-center gap-2">
          <div class="wallpaper-tabs">
            <button
              v-for="content in ['dynamic', 'static'] as const"
              :key="content"
              type="button"
              :aria-pressed="type === content"
              @click="setType(content)"
            >
              <UiIcon :name="content === 'dynamic' ? 'film' : 'image'" :size="14" />
              {{ t('wallpaper.' + content) }}
            </button>
          </div>
          <MeowvOSSelect
            :value="categoryId"
            :label="t('wallpaper.category')"
            :options="[
              { value: null, label: t('wallpaper.all') },
              ...categories.map((category) => ({
                value: category.id,
                label: (category.level === 2 ? '　' : '') + category.name,
              })),
            ]"
            @change="(value) => (categoryId = value)"
          />
          <div class="wallpaper-search min-w-36 flex-1">
            <DesktopSearch
              v-model="search"
              :label="t('wallpaper.search')"
              :clear-label="t('common.clearSearch')"
            />
          </div>
        </div>

        <div
          v-if="view === 'preferences'"
          v-reveal-scrollbar
          class="desktop-app-scroll flex-1 space-y-5 pr-1 wallpaper-preferences"
        >
          <section class="wallpaper-preference-group">
            <h3 class="wallpaper-group-title">{{ t('wallpaper.management') }}</h3>
            <div class="wallpaper-settings-group wallpaper-group-panel">
              <SettingSwitch
                :label="t('wallpaper.takeOver')"
                :checked="managing"
                :disabled="wallpaper.loading"
                @change="(value) => perform(wallpaper.setManager(value))"
              />
              <div class="wallpaper-setting-row">
                {{ t('wallpaper.mode') }}
                <MeowvOSSelect
                  :label="t('wallpaper.mode')"
                  :value="app.preferences.mode"
                  :options="
                    (['fixed', 'random'] as const).map((value) => ({
                      value,
                      label: t('wallpaper.' + value),
                    }))
                  "
                  @change="selectMode"
                />
              </div>
            </div>
          </section>

          <section v-if="app.preferences.mode === 'random'" class="wallpaper-preference-group">
            <h3 class="wallpaper-group-title">{{ t('wallpaper.random') }}</h3>
            <div class="wallpaper-settings-group wallpaper-group-panel">
              <div class="wallpaper-setting-row">
                {{ t('wallpaper.scope') }}
                <MeowvOSSelect
                  :label="t('wallpaper.scope')"
                  :value="app.preferences.random.scope"
                  :options="
                    (['all', 'categories', 'favorites'] as const).map((value) => ({
                      value,
                      label: t('wallpaper.' + value),
                    }))
                  "
                  @change="
                    (value) =>
                      perform(
                        wallpaper.updateAppPreferences((options) => {
                          options.random.scope = value;
                        }),
                      )
                  "
                />
              </div>
              <div class="wallpaper-setting-row">
                {{ t('wallpaper.content') }}
                <MeowvOSSelect
                  :label="t('wallpaper.content')"
                  :value="app.preferences.random.content"
                  :options="
                    (['all', 'static', 'dynamic'] as const).map((value) => ({
                      value,
                      label: t('wallpaper.' + value),
                    }))
                  "
                  @change="
                    (value) =>
                      perform(
                        wallpaper.updateAppPreferences((options) => {
                          options.random.content = value;
                        }),
                      )
                  "
                />
              </div>
              <SettingSwitch
                :label="t('wallpaper.includeMobile')"
                :checked="app.preferences.random.devices.includes('mobile')"
                @change="
                  (value) =>
                    perform(
                      wallpaper.updateAppPreferences((options) => {
                        options.random.devices = value ? ['desktop', 'mobile'] : ['desktop'];
                      }),
                    )
                "
              />
              <div
                v-if="app.preferences.random.scope === 'categories'"
                class="wallpaper-setting-row"
              >
                {{ t('wallpaper.categories') }}
                <MeowvOSMultiSelect
                  :label="t('wallpaper.categories')"
                  :values="app.preferences.random.categoryIds"
                  :options="randomCategoryOptions"
                  :summary="
                    app.preferences.random.categoryIds.length
                      ? t('wallpaper.selectedCount', {
                          count: app.preferences.random.categoryIds.length,
                        })
                      : undefined
                  "
                  @change="
                    (value) =>
                      perform(
                        wallpaper.updateAppPreferences((options) => {
                          options.random.categoryIds = value;
                        }),
                      )
                  "
                />
              </div>
              <SettingSwitch
                :label="t('wallpaper.avoidRepeat')"
                :checked="app.preferences.random.avoidRepeat"
                @change="
                  (value) =>
                    perform(
                      wallpaper.updateAppPreferences((options) => {
                        options.random.avoidRepeat = value;
                      }),
                    )
                "
              />
              <SettingSwitch
                :label="t('wallpaper.schedule')"
                :checked="app.preferences.schedule.enabled"
                @change="
                  (value) =>
                    perform(
                      wallpaper.updateAppPreferences((options) => {
                        options.schedule.enabled = value;
                      }),
                    )
                "
              />
              <div v-if="app.preferences.schedule.enabled" class="wallpaper-setting-row">
                {{ t('wallpaper.interval') }}
                <MeowvOSSelect
                  :label="t('wallpaper.interval')"
                  :value="app.preferences.schedule.intervalMinutes"
                  :options="
                    WALLPAPER_INTERVALS.map((value) => ({
                      value,
                      label:
                        value >= 60
                          ? t('wallpaper.hours', { count: value / 60 })
                          : t('wallpaper.minutes', { count: value }),
                    }))
                  "
                  @change="
                    (value) =>
                      perform(
                        wallpaper.updateAppPreferences((options) => {
                          options.schedule.intervalMinutes = value;
                        }),
                      )
                  "
                />
              </div>
            </div>
          </section>

          <WallpaperEffects
            :effects="{ ...app.preferences.effects, ...wallpaper.previews.app }"
            :t="t"
            @preview="(patch) => wallpaper.previewEffects('app', patch)"
            @update="(patch) => perform(wallpaper.setEffects('app', patch))"
          />
          <section class="wallpaper-preference-group">
            <h3 class="wallpaper-group-title">{{ t('wallpaper.desktopShortcut') }}</h3>
            <div class="wallpaper-settings-group wallpaper-group-panel">
              <div class="wallpaper-setting-row">
                {{ t('wallpaper.shortcut') }}
                <MeowvOSSelect
                  :label="t('wallpaper.shortcut')"
                  :value="app.preferences.shortcut.clickCount"
                  :options="
                    ([0, 2, 3] as const).map((value) => ({
                      value,
                      label: t('wallpaper.shortcut.' + value),
                    }))
                  "
                  @change="
                    (value) =>
                      perform(
                        wallpaper.updateAppPreferences((options) => {
                          options.shortcut.clickCount = value;
                        }),
                      )
                  "
                />
              </div>
            </div>
          </section>
        </div>

        <div v-else ref="scrollList" v-reveal-scrollbar class="desktop-app-scroll min-h-0 flex-1">
          <div v-if="view === 'history' && items.length" class="mb-2 flex justify-end">
            <button type="button" class="desktop-app-button" @click="clearHistory">
              {{ t('wallpaper.clearHistory') }}
            </button>
          </div>

          <div v-if="items.length" class="wallpaper-grid" :aria-busy="queryBusy && browsing">
            <article
              v-for="item in items"
              :key="item.id"
              class="wallpaper-card"
              :data-wallpaper-id="item.id"
            >
              <button
                type="button"
                class="wallpaper-card-main"
                :aria-current="isCurrent(item) ? 'true' : undefined"
                :aria-label="`${title(item)} · ${wallpaperMetadata(item)}`"
                @click="showDetail(item)"
              >
                <WallpaperThumbnail
                  :url="mediaById.get(item.id)?.thumbnail"
                  :device="item.deviceType"
                  :video-url="
                    item.contentType === 'dynamic' ? mediaById.get(item.id)?.preview : null
                  "
                  :paused="previewsPaused"
                  :title="title(item)"
                />
                <span class="wallpaper-card-title truncate">{{ title(item) }}</span>
              </button>
              <button
                type="button"
                class="wallpaper-card-action wallpaper-apply"
                :aria-current="isCurrent(item) ? 'true' : undefined"
                :aria-label="t('wallpaper.apply')"
                :title="t('wallpaper.apply')"
                :disabled="wallpaper.loading || !catalogSource(item)"
                @click.stop="perform(wallpaper.applyCatalog(item, true), true)"
              >
                <UiIcon
                  :name="isCurrent(item) ? 'confirm' : 'desktop'"
                  :size="16"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                class="wallpaper-card-action wallpaper-favorite"
                :aria-pressed="favoriteIds.has(item.id)"
                :aria-label="
                  t(
                    favoriteIds.has(item.id)
                      ? 'wallpaper.unfavoriteNamed'
                      : 'wallpaper.favoriteNamed',
                    {
                      title: `${title(item)} · ${wallpaperMetadata(item)}`,
                    },
                  )
                "
                @click.stop="perform(wallpaper.toggleFavorite(item))"
              >
                <UiIcon
                  :name="favoriteIds.has(item.id) ? 'star-filled' : 'star'"
                  :size="16"
                  aria-hidden="true"
                />
              </button>
            </article>
          </div>
          <p v-if="queryBusy && browsing" class="desktop-caption my-3 text-center" role="status">
            {{ t('common.loading') }}
          </p>
          <div
            v-else-if="queryError && browsing"
            class="my-3 flex items-center justify-center gap-2"
          >
            <p role="alert">{{ t('wallpaper.catalogError') }}</p>
            <button type="button" class="desktop-app-button" @click="retryQuery">
              {{ t('common.retry') }}
            </button>
          </div>
          <p v-else-if="!items.length" class="desktop-caption my-3 text-center">
            {{ t('wallpaper.empty') }}
          </p>
          <div
            v-if="browsing && cursor && !queryError"
            ref="pageEnd"
            class="my-3 flex justify-center"
          >
            <button
              type="button"
              class="desktop-app-button"
              :disabled="queryBusy"
              @click="loadMore"
            >
              {{ t('wallpaper.loadMore') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wallpaper-main {
  container-type: size;
}
.wallpaper-preference-group {
  display: grid;
  gap: 8px;
}
.wallpaper-group-title {
  padding-inline: 3px;
  font-size: var(--text-control-size);
  font-weight: 600;
  color: var(--text-secondary);
}
.wallpaper-group-panel {
  padding-block: 4px;
}
.wallpaper-group-panel > :first-child {
  border-start-start-radius: 12px;
  border-start-end-radius: 12px;
}
.wallpaper-group-panel > :last-child {
  border-end-start-radius: 12px;
  border-end-end-radius: 12px;
}
.wallpaper-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 176px), 1fr));
}
.wallpaper-card {
  position: relative;
  overflow: hidden;
  border-radius: 10px;
  background: var(--meowv-os-tile);
}
.wallpaper-card-main {
  display: grid;
  width: 100%;
  min-width: 0;
  text-align: left;
}
.wallpaper-card-main[aria-current='true'] {
  background: var(--meowv-os-selected);
}
.wallpaper-card-title {
  padding: 8px;
  font-size: var(--text-control-size);
}
.wallpaper-card-main[aria-current='true'] .wallpaper-card-title {
  color: var(--meowv-os-accent);
  font-weight: 600;
}
.wallpaper-card-main:focus-visible {
  border-radius: inherit;
}
.wallpaper-card :deep(.wallpaper-thumbnail img),
.wallpaper-card :deep(.wallpaper-thumbnail-video) {
  transition:
    transform 0.25s ease,
    filter 0.2s ease;
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .wallpaper-card:hover :deep(.wallpaper-thumbnail img),
  .wallpaper-card:hover :deep(.wallpaper-thumbnail-video) {
    filter: brightness(0.93) saturate(1.04);
    transform: scale(1.025);
  }
}
.wallpaper-card-action {
  --wallpaper-action-badge: light-dark(rgb(255 255 255 / 68%), rgb(67 76 93 / 72%));
  position: absolute;
  top: 6px;
  right: 6px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: light-dark(rgb(21 27 39 / 82%), var(--meowv-os-on-image));
  isolation: isolate;
}
.wallpaper-apply {
  right: 38px;
}
.wallpaper-favorite:disabled,
.wallpaper-apply:disabled {
  cursor: default;
  opacity: 0.55;
}
.wallpaper-card-action::before {
  content: '';
  position: absolute;
  z-index: -1;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--wallpaper-action-badge);
  box-shadow:
    inset 0 0 0 1px light-dark(rgb(255 255 255 / 58%), rgb(255 255 255 / 18%)),
    0 2px 6px light-dark(rgb(21 27 39 / 16%), rgb(0 0 0 / 22%));
  backdrop-filter: blur(10px) saturate(1.15);
}
@media (hover: hover) {
  .wallpaper-card-action:not(:disabled):hover::before {
    background: color-mix(in srgb, var(--wallpaper-action-badge) 86%, white);
  }
}
.wallpaper-favorite[aria-pressed='true']::before,
.wallpaper-apply[aria-current='true']::before {
  background: color-mix(in srgb, var(--meowv-os-accent) 45%, var(--wallpaper-action-badge));
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .wallpaper-card-action:not(:disabled):hover {
    scale: 1.06;
  }
}
@media (pointer: coarse) {
  .wallpaper-card-action {
    top: 0;
    right: 0;
    width: 44px;
    height: 44px;
  }
  .wallpaper-apply {
    right: 48px;
  }
  .wallpaper-card-action::before {
    width: 44px;
    height: 44px;
  }
}
.wallpaper-preferences {
  max-width: 680px;
  width: 100%;
  margin-inline: auto;
}
.wallpaper-nav-divider {
  height: 1px;
  margin: 10px 12px;
  background: var(--meowv-os-divider);
}
@container (min-width: 1120px) {
  .wallpaper-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}
@container (max-width: 720px) {
  .wallpaper-app-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: 12px;
  }
  .desktop-nav {
    display: flex;
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .desktop-nav-item {
    flex: none;
    width: auto;
    white-space: nowrap;
  }
  .wallpaper-nav-divider {
    width: 1px;
    height: 24px;
    flex: none;
    align-self: center;
    margin: 0 4px;
  }
  .wallpaper-search {
    flex-basis: 100%;
    min-width: 0;
  }
}
@container (max-width: 420px) {
  .wallpaper-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}
@media (forced-colors: active) {
  .wallpaper-card-main:focus-visible,
  .wallpaper-card-action:focus-visible {
    outline-color: Highlight;
  }
}
</style>

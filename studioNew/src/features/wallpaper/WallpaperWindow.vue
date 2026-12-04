<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { defaultT as t } from '@/i18n';
import type { WallpaperContent, WallpaperDevice } from '@/domain/wallpaper';
import { WALLPAPER_INTERVALS, wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import { UiIcon, type UiIconName } from '@/shared/icons';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import StudioSelect from '@/shared/ui/StudioSelect.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';
import { showToast } from '@/shared/composables/useToast';
import { wallpaperRepository } from './catalog/repository';
import type { WallpaperCategory, WallpaperCursor, WallpaperItem } from './catalog/types';
import WallpaperThumbnail from './components/WallpaperThumbnail.vue';
import WallpaperEffects from './components/WallpaperEffects.vue';
import { catalogSource, useWallpaperStore, wallpaperError } from './runtime/store';

type View = WallpaperDevice | 'favorites' | 'history' | 'preferences';
const wallpaper = useWallpaperStore();
const nav: readonly View[] = ['desktop', 'mobile', 'favorites', 'history', 'preferences'];
const navIcons: Record<View, UiIconName> = {
  desktop: 'system',
  mobile: 'browser',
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
const retry = ref(0);
const detail = shallowRef<WallpaperItem>();
const browseContent = ref<HTMLElement>();
const showVideo = ref(false);
const online = ref(navigator.onLine);
let queryController = new AbortController();

const browsing = computed(() => view.value === 'desktop' || view.value === 'mobile');
const app = computed(() => wallpaper.state.config.desktop.app);
const managing = computed(() => wallpaper.state.config.desktop.manager === 'app');
const items = computed<WallpaperItem[]>(() => {
  if (view.value === 'favorites') return wallpaper.state.favorites;
  if (view.value === 'history')
    return [...wallpaper.state.history].reverse().map((source) => ({
      id: source.wallpaperId,
      title: source.title ?? null,
      deviceType: source.device,
      contentType: source.mediaType === 'video' ? 'dynamic' : 'static',
      coverUrl: source.posterUrl ?? (source.mediaType === 'image' ? source.url : null),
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
const status = computed(() =>
  wallpaper.loading
    ? 'wallpaper.loading'
    : wallpaper.unavailable
      ? 'wallpaper.unavailable'
      : !online.value
        ? 'wallpaper.status.offline'
        : !managing.value
          ? 'wallpaper.status.manual'
          : 'wallpaper.status.' + app.value.preferences.mode,
);

function setView(next: View) {
  if (view.value === next) return;
  detail.value = undefined;
  categoryId.value = null;
  view.value = next;
}
function setType(next: WallpaperContent) {
  categoryId.value = null;
  type.value = next;
}
function title(item: WallpaperItem) {
  return item.title || t('wallpaper.unnamed', { id: item.id });
}
function media(url: string | null | undefined): string | undefined {
  return url && wallpaperUrlIsAllowed(url) ? url : undefined;
}

async function loadPage(append: boolean, signal = queryController.signal) {
  if (view.value !== 'desktop' && view.value !== 'mobile') return;
  const device = view.value;
  const content = type.value;
  queryBusy.value = true;
  queryError.value = false;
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
    if (!signal.aborted) queryError.value = true;
  } finally {
    if (!signal.aborted) queryBusy.value = false;
  }
}
watch(
  [view, type, categoryId, search, retry],
  ([nextView, nextType, , term], previous, onCleanup) => {
    queryController.abort();
    queryController = new AbortController();
    const signal = queryController.signal;
    queryBusy.value = false;
    if (!browsing.value) return;
    if (nextView !== previous?.[0] || nextType !== previous?.[1]) categories.value = [];
    results.value = [];
    cursor.value = null;
    if (previous && term !== previous[3]) {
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
function showDetail(item: WallpaperItem) {
  showVideo.value = false;
  detail.value = item;
  void nextTick(() => {
    if (browseContent.value) browseContent.value.scrollTop = 0;
  });
}
function connectionChanged() {
  online.value = navigator.onLine;
}
window.addEventListener('online', connectionChanged);
window.addEventListener('offline', connectionChanged);
onBeforeUnmount(() => {
  wallpaper.previewEffects('app');
  queryController.abort();
  window.removeEventListener('online', connectionChanged);
  window.removeEventListener('offline', connectionChanged);
});
</script>

<template>
  <div class="desktop-split" data-wallpaper-window>
    <div class="desktop-split-columns wallpaper-app-layout">
      <aside v-reveal-scrollbar class="desktop-sidebar desktop-app-scroll">
        <nav class="desktop-nav" :aria-label="t('wallpaper.title')">
          <DesktopSidebarItem
            v-for="option in nav"
            :key="option"
            :selected="option === view"
            @click="setView(option)"
          >
            <UiIcon :name="navIcons[option]" :size="18" />
            <span>{{ t('wallpaper.' + option) }}</span>
          </DesktopSidebarItem>
        </nav>
      </aside>

      <div class="wallpaper-main flex min-h-0 min-w-0 flex-col gap-3">
        <div v-if="browsing" class="flex flex-wrap items-center gap-2">
          <div class="wallpaper-tabs">
            <button
              v-for="content in ['dynamic', 'static'] as const"
              :key="content"
              type="button"
              :aria-pressed="type === content"
              @click="setType(content)"
            >
              {{ t('wallpaper.' + content) }}
            </button>
          </div>
          <StudioSelect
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
          <div class="min-w-36 flex-1">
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
          <fieldset class="wallpaper-settings-group">
            <legend>{{ t('wallpaper.management') }}</legend>
            <SettingSwitch
              :label="t('wallpaper.takeOver')"
              :checked="managing"
              :disabled="wallpaper.loading"
              @change="(value) => perform(wallpaper.setManager(value))"
            />
            <div class="wallpaper-setting-row">
              {{ t('wallpaper.mode') }}
              <StudioSelect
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
          </fieldset>

          <fieldset v-if="app.preferences.mode === 'random'" class="wallpaper-settings-group">
            <legend>{{ t('wallpaper.random') }}</legend>
            <div class="wallpaper-setting-row">
              {{ t('wallpaper.scope') }}
              <StudioSelect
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
              <StudioSelect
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
              class="wallpaper-category-choices max-h-40 overflow-y-auto desktop-app-scroll px-3 py-2"
            >
              <label
                v-for="category in randomCategories"
                :key="category.id"
                class="flex min-w-0 items-center gap-2 text-sm"
                :title="
                  t('wallpaper.' + category.deviceType) +
                  ' · ' +
                  t('wallpaper.' + category.contentType) +
                  ' · ' +
                  category.name
                "
              >
                <input
                  type="checkbox"
                  :aria-label="
                    t('wallpaper.' + category.deviceType) +
                    ' · ' +
                    t('wallpaper.' + category.contentType) +
                    ' · ' +
                    category.name
                  "
                  :checked="app.preferences.random.categoryIds.includes(category.id)"
                  @change="
                    perform(
                      wallpaper.updateAppPreferences((options) => {
                        options.random.categoryIds = ($event.target as HTMLInputElement).checked
                          ? [...options.random.categoryIds, category.id]
                          : options.random.categoryIds.filter((id) => id !== category.id);
                      }),
                    )
                  "
                />
                <span class="truncate">{{ category.name }}</span>
              </label>
              <p v-if="!randomCategories.length" class="desktop-caption">
                {{ t('wallpaper.empty') }}
              </p>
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
              <StudioSelect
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
          </fieldset>

          <WallpaperEffects
            :effects="{ ...app.preferences.effects, ...wallpaper.previews.app }"
            :t="t"
            @preview="(patch) => wallpaper.previewEffects('app', patch)"
            @update="(patch) => perform(wallpaper.setEffects('app', patch))"
          />
          <fieldset class="wallpaper-settings-group">
            <legend>{{ t('wallpaper.desktopShortcut') }}</legend>
            <div class="wallpaper-setting-row">
              {{ t('wallpaper.shortcut') }}
              <StudioSelect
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
          </fieldset>
        </div>

        <div
          v-else
          ref="browseContent"
          v-reveal-scrollbar
          class="desktop-app-scroll min-h-0 flex-1"
        >
          <div v-if="view === 'history' && items.length" class="mb-2 flex justify-end">
            <button
              type="button"
              class="desktop-app-button"
              @click="perform(wallpaper.clearHistory())"
            >
              {{ t('wallpaper.clearHistory') }}
            </button>
          </div>

          <section v-if="detail" class="wallpaper-detail mb-3">
            <div class="flex items-center justify-between gap-3">
              <h2 class="desktop-content-title min-w-0 truncate">{{ title(detail) }}</h2>
              <button
                type="button"
                class="desktop-app-button desktop-app-button--icon"
                :aria-label="t('common.close')"
                @click="detail = undefined"
              >
                <UiIcon name="close" :size="18" />
              </button>
            </div>
            <video
              v-if="showVideo && media(detail.previewVideoUrl)"
              :src="media(detail.previewVideoUrl)"
              :poster="media(detail.coverUrl)"
              class="wallpaper-preview"
              autoplay
              muted
              controls
              loop
              playsinline
              @error="showVideo = false"
            />
            <WallpaperThumbnail
              v-else
              :url="detail.coverUrl"
              :title="title(detail)"
              class="wallpaper-preview"
            />
            <p v-if="detail.author || detail.width || detail.height" class="desktop-caption">
              {{
                [
                  detail.author,
                  detail.width && detail.height ? detail.width + ' × ' + detail.height : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="studio-primary-button"
                :disabled="wallpaper.loading || !catalogSource(detail)"
                @click="perform(wallpaper.applyCatalog(detail), true)"
              >
                {{ t('wallpaper.apply') }}
              </button>
              <button
                type="button"
                class="desktop-app-button"
                :aria-pressed="favoriteIds.has(detail.id)"
                @click="perform(wallpaper.toggleFavorite(detail))"
              >
                {{ t(favoriteIds.has(detail.id) ? 'wallpaper.unfavorite' : 'wallpaper.favorite') }}
              </button>
              <button
                v-if="media(detail.previewVideoUrl) && !showVideo"
                type="button"
                class="desktop-app-button"
                @click="showVideo = true"
              >
                {{ t('wallpaper.previewVideo') }}
              </button>
              <a
                v-if="catalogSource(detail)"
                class="desktop-app-button"
                :href="catalogSource(detail)?.url"
                target="_blank"
                rel="noopener noreferrer"
                download
                >{{ t('wallpaper.openMedia') }}</a
              >
            </div>
          </section>

          <div v-if="items.length" class="wallpaper-grid">
            <article
              v-for="item in items"
              :key="item.id"
              class="wallpaper-card"
              :data-wallpaper-id="item.id"
            >
              <button
                type="button"
                class="wallpaper-card-main"
                :aria-current="
                  app.current?.kind === 'catalog' && app.current.wallpaperId === item.id
                    ? 'true'
                    : undefined
                "
                :aria-label="title(item)"
                @click="showDetail(item)"
              >
                <WallpaperThumbnail :url="item.coverUrl" :device="item.deviceType" />
                <span class="wallpaper-card-title truncate">{{ title(item) }}</span>
              </button>
              <button
                type="button"
                class="wallpaper-favorite"
                :aria-pressed="favoriteIds.has(item.id)"
                :aria-label="
                  t(favoriteIds.has(item.id) ? 'wallpaper.unfavorite' : 'wallpaper.favorite')
                "
                @click="perform(wallpaper.toggleFavorite(item))"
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
            <button type="button" class="desktop-app-button" @click="retry++">
              {{ t('common.retry') }}
            </button>
          </div>
          <p v-else-if="!items.length" class="desktop-caption my-3 text-center">
            {{ t('wallpaper.empty') }}
          </p>
          <button
            v-if="cursor && browsing && !queryBusy && !queryError"
            type="button"
            class="desktop-app-button mx-auto my-2 flex"
            @click="loadPage(true)"
          >
            {{ t('wallpaper.expand') }}
          </button>
        </div>

        <footer
          class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--studio-divider)] pt-2"
        >
          <span class="desktop-caption" role="status">{{ t(status) }}</span>
          <div class="flex gap-1">
            <button
              v-if="!managing"
              type="button"
              class="desktop-app-button"
              :disabled="wallpaper.loading"
              @click="perform(wallpaper.setManager(true))"
            >
              {{ t('wallpaper.takeOver') }}
            </button>
            <template v-else>
              <button
                type="button"
                class="desktop-app-button"
                :disabled="wallpaper.loading || wallpaper.state.historyIndex <= 0"
                @click="perform(wallpaper.previousWallpaper())"
              >
                {{ t('wallpaper.previous') }}
              </button>
              <button
                type="button"
                class="desktop-app-button"
                :disabled="wallpaper.loading"
                @click="perform(wallpaper.nextWallpaper())"
              >
                {{ t('wallpaper.next') }}
              </button>
              <button
                v-if="view === 'preferences'"
                type="button"
                class="desktop-app-button"
                @click="perform(wallpaper.setManager(false))"
              >
                {{ t('wallpaper.release') }}
              </button>
            </template>
          </div>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wallpaper-main {
  container-type: size;
}
.wallpaper-category-choices {
  display: grid;
  gap: 8px 16px;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
}
.wallpaper-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 160px), 1fr));
}
.wallpaper-card {
  position: relative;
  overflow: hidden;
  border-radius: 10px;
  background: var(--studio-tile);
}
.wallpaper-card-main {
  display: grid;
  width: 100%;
  min-width: 0;
  text-align: left;
}
.wallpaper-card-main:hover {
  background: var(--studio-selected);
}
.wallpaper-card-main[aria-current='true'] {
  background: var(--studio-selected);
}
.wallpaper-card-title {
  padding: 8px;
  font-size: 13px;
}
.wallpaper-favorite {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--studio-image-badge);
  color: var(--studio-on-image);
}
.wallpaper-favorite[aria-pressed='true'] {
  color: color-mix(in srgb, var(--accent) 70%, #f4f6fb);
}
.wallpaper-favorite:hover {
  background: var(--studio-image-badge);
  scale: 1.06;
}
.wallpaper-preferences {
  max-width: 680px;
  width: 100%;
  margin-inline: auto;
}
.wallpaper-detail {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: 12px;
  background: var(--studio-tile);
}
.wallpaper-preview {
  width: 100%;
  max-height: min(46cqh, 320px);
  border-radius: 10px;
  object-fit: contain;
  background: #182b49;
}
@container (max-width: 560px) {
  .wallpaper-app-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .desktop-nav {
    display: flex;
    overflow: auto;
  }
  .desktop-nav-item {
    flex: none;
    width: auto;
    white-space: nowrap;
  }
}
</style>

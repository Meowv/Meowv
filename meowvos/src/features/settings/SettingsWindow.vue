<script setup lang="ts">
import { SUPPORTED_LOCALES } from '@/i18n';
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore, useAvatarBlobUrl } from '@/features/account';
import {
  APPEARANCE_MODES,
  LOCK_IDLE_OPTIONS,
  THEME_COLORS,
  usePreferencesStore,
  type AppearanceMode,
  type LinkOpenMode,
} from '@/features/preferences';
import { DESKTOP_SCROLL_DIRECTIONS, type DesktopScrollDirection } from '@/domain/desktop';
import {
  DOCK_MAGNIFICATION,
  DOCK_SIZE,
  MINIMIZE_EFFECTS,
  TITLE_DOUBLE_CLICK_ACTIONS,
  type DockPreferences,
} from '@/domain/dock';
import {
  appearanceIcons,
  AppIcon,
  SystemIcon,
  UiIcon,
  type AppIconName,
  type SystemIconName,
} from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';
import TimeZonePicker from '@/shared/ui/TimeZonePicker.vue';
import { systemTimeZone, timeZoneLabel } from '@/shared/time/timeZones';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { useWindowCommands } from '@/shared/windows/commands';
import { WINDOW_HEADER_TITLE } from '@/shared/windows/header';
import SettingsSelect from '@/shared/ui/MeowvOSSelect.vue';
import TypographySettings from './TypographySettings.vue';
import ProfileSettings from './ProfileSettings.vue';
import WallpaperSettings from './WallpaperSettings.vue';
import './settings.css';

const props = defineProps<{ destination?: string }>();
// WindowHost 会为每个窗口组件绑定 close；声明后监听才会被消费，不会落到 fragment 根节点上。
const emit = defineEmits<{ close: []; openAuth: []; openWallpaper: [] }>();
const settings = usePreferencesStore();
const t = settings.t;
const auth = useAuthStore();
const { blobUrl } = useAvatarBlobUrl();
const profileTitle = computed(
  () => settings.displayName || auth.profile?.email || t('profile.title'),
);
const profileSubtitle = computed(() => {
  if (!auth.profile) return t('auth.loginTab');
  return settings.displayName ? auth.profile.email : t('profile.title');
});
const header = inject(WINDOW_HEADER_TITLE, ref(null));
const content = ref<HTMLElement>();
const tab = ref<Tab>('profile');
const root = ref<HTMLElement>();
const {
  state: sidebar,
  drawerVisible,
  sidebarId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'settings', root, narrowWidth: 560, drawerOnly: true });
const hosted = useWindowCommands(
  () =>
    sidebar.narrow
      ? [
          {
            id: 'view.toggle-sidebar',
            section: 'view',
            label: t(drawerVisible.value ? 'settings.hideCategories' : 'settings.showCategories'),
            icon: 'layout-sidebar',
            placement: 'leading',
            expanded: drawerVisible.value,
            controls: sidebarId.value,
            invoke: () => sidebar.setSidebar(!drawerVisible.value),
          },
        ]
      : [],
  () => tab.value,
);
const narrow = computed(() => hosted && sidebar.narrow);
const scrollPositions = new Map<Tab, number>();

type NavIcon = { kind: 'system'; name: SystemIconName } | { kind: 'app'; name: AppIconName };
const NAV: { id: Exclude<Tab, 'profile'>; icon: NavIcon; label: string }[] = [
  { id: 'general', icon: { kind: 'system', name: 'preferences' }, label: 'settings.tab.general' },
  { id: 'lock', icon: { kind: 'system', name: 'lock' }, label: 'settings.tab.lock' },
  { id: 'wallpaper', icon: { kind: 'app', name: 'wallpapers' }, label: 'settings.tab.wallpaper' },
  { id: 'dock', icon: { kind: 'system', name: 'dock' }, label: 'settings.tab.dock' },
  { id: 'stage', icon: { kind: 'system', name: 'stage' }, label: 'stage.manager' },
];
type Tab = 'profile' | 'general' | 'lock' | 'wallpaper' | 'dock' | 'stage';
const lockOptions = computed(() =>
  LOCK_IDLE_OPTIONS.map((value) => ({
    value,
    label: value
      ? t('settings.general.minutes', { count: value / 60 })
      : t('settings.general.never'),
  })),
);

const linkOptions = computed(() =>
  (['new-tab', 'same-tab'] as const satisfies readonly LinkOpenMode[]).map((value) => ({
    value,
    label: t('settings.general.linkOpenMode.' + value),
  })),
);

const scrollDirectionOptions = computed(() =>
  DESKTOP_SCROLL_DIRECTIONS.map((value) => ({
    value,
    label: t('settings.general.desktopScrollDirection.' + value),
  })),
);

/** 「跟随系统」那一项带上当前系统时区的名字，用户才知道不选是什么效果。 */
const followSystemLabel = computed(() =>
  t('common.timeZone.followSystem', {
    zone: timeZoneLabel(systemTimeZone(), t),
  }),
);

function pageLabel(page: Tab): string {
  return t(NAV.find((item) => item.id === page)?.label ?? 'profile.title');
}

function navigate(page: Tab): void {
  tab.value = page;
  if (drawerVisible.value) {
    closeDrawer();
    void nextTick(() => content.value?.focus({ preventScroll: true }));
  }
}

watch(tab, (page, previous) => {
  scrollPositions.set(previous, content.value?.scrollTop ?? 0);
  void nextTick(() => {
    if (content.value && page === tab.value)
      content.value.scrollTop = scrollPositions.get(page) ?? 0;
  });
});
watch(
  () => props.destination,
  (value) => {
    if (value?.startsWith('profile:')) navigate('profile');
  },
);
onBeforeUnmount(() => {
  cancelAnimationFrame(dockPreviewFrame);
  settings.previewDock(null);
});

function save(operation: () => Promise<unknown>): void {
  void operation().catch(() =>
    showToast(t('desktop.saveFailed'), {
      kind: 'error',
      key: 'save-settings',
      action: { label: t('common.retry'), run: () => save(operation) },
    }),
  );
}

function changeDesktopScrollDirection(value: DesktopScrollDirection): void {
  save(() => settings.setDesktopScrollDirection(value));
}

function changeAppearance(mode: AppearanceMode, event: Event): void {
  const group = (event.currentTarget as HTMLInputElement).closest('[role="radiogroup"]');
  save(async () => {
    try {
      await settings.setAppearance(mode);
    } finally {
      // Native radios change before storage completes. Restore the saved value if writing fails.
      const selected = group?.querySelector<HTMLInputElement>(
        `input[value="${settings.appearance}"]`,
      );
      if (selected) selected.checked = true;
    }
  });
}

function setDock<K extends keyof DockPreferences>(key: K, value: DockPreferences[K]): void {
  save(() => settings.setDock(key, value));
}

function rangeProgress(value: number, { min, max }: { min: number; max: number }): string {
  return `${((value - min) / (max - min)) * 100}%`;
}
function rangeValue(event: Event): number {
  return Number((event.target as HTMLInputElement).value);
}
let dockPreviewFrame = 0;
function previewRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  const value = rangeValue(event);
  cancelAnimationFrame(dockPreviewFrame);
  dockPreviewFrame = requestAnimationFrame(() => settings.previewDock({ [key]: value }));
}
function saveRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  const value = rangeValue(event);
  cancelAnimationFrame(dockPreviewFrame);
  settings.previewDock({ [key]: value });
  save(async () => {
    try {
      await settings.setDock(key, value);
    } finally {
      settings.clearDockPreview(key, value);
    }
  });
}
</script>

<template>
  <Teleport v-if="header" :to="header">
    <div class="settings-header">
      <span class="truncate">{{ pageLabel(tab) }}</span>
    </div>
  </Teleport>
  <div ref="root" class="desktop-split" :data-narrow="narrow ? '' : undefined">
    <div
      class="desktop-split-columns settings-layout"
      :class="{ 'desktop-split-columns--collapsible': narrow }"
    >
      <Transition name="sidebar-scrim">
        <button
          v-if="drawerVisible"
          type="button"
          class="desktop-sidebar-backdrop"
          tabindex="-1"
          :aria-label="t('settings.hideCategories')"
          @click="closeDrawer"
        />
      </Transition>
      <aside
        :data-sidebar-motion="narrow ? 'drawer' : undefined"
        :inert="narrow && !drawerVisible ? true : undefined"
        :id="sidebarId"
        class="desktop-sidebar settings-sidebar"
        :aria-label="t('desktop.settings')"
      >
        <DesktopSidebarItem
          class="settings-nav-item settings-account-nav"
          :selected="tab === 'profile'"
          @click="navigate('profile')"
        >
          <span class="settings-account-icon">
            <img v-if="blobUrl" :src="blobUrl" alt="" class="size-full rounded-full object-cover" />
            <span v-else-if="auth.profile">{{ auth.profile.email[0]?.toUpperCase() }}</span>
            <UiIcon v-else name="user" :size="28" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ profileTitle }}</span>
            <small class="desktop-caption block truncate">{{ profileSubtitle }}</small>
          </span>
          <UiIcon name="chevron-right" :size="16" class="settings-account-chevron" />
        </DesktopSidebarItem>

        <nav
          v-reveal-scrollbar
          class="desktop-nav desktop-app-scroll settings-nav-items"
          :aria-label="t('desktop.settings')"
        >
          <DesktopSidebarItem
            v-for="page in NAV"
            :key="page.id"
            class="settings-nav-item"
            :selected="tab === page.id"
            @click="navigate(page.id)"
          >
            <AppIcon v-if="page.icon.kind === 'app'" :name="page.icon.name" :size="24" />
            <SystemIcon v-else :name="page.icon.name" :size="24" />
            <span class="min-w-0 truncate">{{ t(page.label) }}</span>
          </DesktopSidebarItem>
        </nav>
      </aside>

      <div
        v-reveal-scrollbar
        ref="content"
        class="desktop-split-main settings-content desktop-app-scroll"
        :data-settings-page="tab"
        :inert="drawerVisible || undefined"
        tabindex="-1"
        role="region"
        :aria-label="pageLabel(tab)"
      >
        <div :key="tab" class="settings-page desktop-content-enter">
          <ProfileSettings
            v-if="tab === 'profile'"
            :t="t"
            :avatar="blobUrl"
            @change-name="(name) => save(() => settings.setDisplayName(name))"
            @open-auth="emit('openAuth')"
          />
          <WallpaperSettings
            v-else-if="tab === 'wallpaper'"
            :t="t"
            @open-wallpaper="emit('openWallpaper')"
          />
          <section v-else-if="tab === 'general'" class="space-y-6">
            <div class="space-y-2">
              <h2 class="settings-group-title">{{ t('common.language') }}</h2>
              <div class="settings-group">
                <div id="setting-general-language" class="settings-row">
                  <span>{{ t('settings.general.language') }}</span>
                  <SettingsSelect
                    :label="t('settings.general.language')"
                    :value="settings.language"
                    :options="
                      SUPPORTED_LOCALES.map((value) => ({
                        value,
                        label: t('common.language.' + value),
                      }))
                    "
                    @change="(value) => save(() => settings.setLanguage(value))"
                  />
                </div>
                <div id="setting-general-timezone" class="settings-row">
                  <span>{{ t('settings.general.timeZone') }}</span>
                  <div class="settings-timezone">
                    <TimeZonePicker
                      field-id="setting-general-timezone-picker"
                      :model-value="settings.timeZone"
                      :t="t"
                      :local-label="followSystemLabel"
                      :local-summary="narrow ? t('common.timeZone.followSystemShort') : undefined"
                      compact
                      @update:model-value="(zone) => save(() => settings.setTimeZone(zone))"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div class="space-y-2">
              <h2 class="settings-group-title">{{ t('settings.general.appearance') }}</h2>
              <div class="settings-group">
                <div class="settings-row settings-appearance-row">
                  <span id="settings-appearance-label">{{ t('settings.appearance.label') }}</span>
                  <div
                    class="settings-appearance-options"
                    role="radiogroup"
                    aria-labelledby="settings-appearance-label"
                  >
                    <label
                      v-for="mode in APPEARANCE_MODES"
                      :key="mode"
                      class="settings-appearance-option"
                    >
                      <input
                        class="sr-only"
                        type="radio"
                        name="meowv-os-appearance"
                        :value="mode"
                        :checked="settings.appearance === mode"
                        @change="changeAppearance(mode, $event)"
                      />
                      <span>
                        <UiIcon :name="appearanceIcons[mode]" :size="16" />
                        {{ t('settings.appearance.' + mode) }}
                      </span>
                    </label>
                  </div>
                </div>
                <div class="settings-row settings-theme-row">
                  <span>{{ t('settings.general.themeColor') }}</span>
                  <div
                    class="settings-theme-colors"
                    role="group"
                    :aria-label="t('settings.general.themeColor')"
                  >
                    <button
                      v-for="(color, key) in THEME_COLORS"
                      :key="key"
                      type="button"
                      class="settings-theme-color"
                      :style="{ '--swatch': color }"
                      :aria-label="t('settings.themeColor.' + key)"
                      :title="t('settings.themeColor.' + key)"
                      :aria-pressed="settings.themeColor === key"
                      @click="save(() => settings.setThemeColor(key))"
                    />
                  </div>
                </div>
                <TypographySettings @save="save" />
              </div>
            </div>
            <div class="space-y-2">
              <h2 class="settings-group-title">{{ t('settings.general.desktop') }}</h2>
              <div class="settings-group">
                <div id="setting-general-links" class="settings-row">
                  <span>{{ t('settings.general.linkOpenMode') }}</span>
                  <SettingsSelect
                    :label="t('settings.general.linkOpenMode')"
                    :value="settings.linkOpenMode"
                    :options="linkOptions"
                    @change="(value) => save(() => settings.setLinkOpenMode(value))"
                  />
                </div>
                <div id="setting-general-desktop-scroll-direction" class="settings-row">
                  <span>{{ t('settings.general.desktopScrollDirection') }}</span>
                  <SettingsSelect
                    :label="t('settings.general.desktopScrollDirection')"
                    :value="settings.desktopScrollDirection"
                    :options="scrollDirectionOptions"
                    @change="changeDesktopScrollDirection"
                  />
                </div>
              </div>
            </div>
          </section>
          <section v-else-if="tab === 'lock'" class="space-y-5">
            <div class="settings-group">
              <div id="setting-lock-idle" class="settings-row">
                <span>{{ t('settings.lock.idle') }}</span>
                <SettingsSelect
                  :label="t('settings.lock.idle')"
                  :value="settings.lockIdleTimeout"
                  :options="lockOptions"
                  @change="(value) => save(() => settings.setLockIdleTimeout(value))"
                />
              </div>
              <SettingSwitch
                v-if="settings.lockIdleTimeout > 0"
                id="setting-lock-space"
                :label="t('settings.lock.space')"
                :checked="settings.holdSpaceToLock"
                @change="(value) => save(() => settings.setHoldSpaceToLock(value))"
              />
              <!-- 头像来自当前账号，游客没有可显示的图像，因此不提供这个开关。 -->
              <SettingSwitch
                v-if="auth.isAuthenticated"
                id="setting-lock-avatar"
                :label="t('settings.lock.avatar')"
                :checked="settings.lockScreenAvatar"
                @change="(value) => save(() => settings.setLockScreenAvatar(value))"
              />
              <SettingSwitch
                id="setting-lock-name"
                :label="t('settings.lock.name')"
                :checked="settings.lockScreenName"
                @change="(value) => save(() => settings.setLockScreenName(value))"
              />
            </div>
          </section>
          <section v-else-if="tab === 'dock'" class="space-y-5">
            <div class="settings-group">
              <label id="setting-dock-size" class="settings-row">
                <span>{{ t('settings.dock.size') }}</span>
                <input
                  type="range"
                  :min="DOCK_SIZE.min"
                  :max="DOCK_SIZE.max"
                  :step="DOCK_SIZE.step"
                  :value="settings.dock.dockSize"
                  :style="{ '--range-progress': rangeProgress(settings.dock.dockSize, DOCK_SIZE) }"
                  :aria-valuetext="`${settings.dock.dockSize} px`"
                  @input="previewRange('dockSize', $event)"
                  @change="saveRange('dockSize', $event)"
                />
              </label>
              <label id="setting-dock-magnification" class="settings-row">
                <span>{{ t('settings.dock.magnification') }}</span>
                <input
                  type="range"
                  :min="DOCK_MAGNIFICATION.min"
                  :max="DOCK_MAGNIFICATION.max"
                  :step="DOCK_MAGNIFICATION.step"
                  :value="settings.dock.dockMagnification"
                  :style="{
                    '--range-progress': rangeProgress(
                      settings.dock.dockMagnification,
                      DOCK_MAGNIFICATION,
                    ),
                  }"
                  :aria-valuetext="
                    settings.dock.dockMagnification === 1
                      ? t('settings.dock.effect.off')
                      : `${settings.dock.dockMagnification}×`
                  "
                  @input="previewRange('dockMagnification', $event)"
                  @change="saveRange('dockMagnification', $event)"
                />
              </label>
            </div>
            <div class="space-y-2">
              <h2 class="settings-group-title">{{ t('settings.dock.windows') }}</h2>
              <div class="settings-group">
                <div id="setting-dock-minimize" class="settings-row">
                  <span>{{ t('settings.dock.minimize') }}</span>
                  <SettingsSelect
                    :label="t('settings.dock.minimize')"
                    :value="settings.dock.dockMinimizeEffect"
                    :options="
                      MINIMIZE_EFFECTS.map((value) => ({
                        value,
                        label: t(`settings.dock.effect.${value}`),
                      }))
                    "
                    @change="(value) => setDock('dockMinimizeEffect', value)"
                  />
                </div>
                <div id="setting-dock-title" class="settings-row">
                  <span>{{ t('settings.dock.titleAction') }}</span>
                  <SettingsSelect
                    :label="t('settings.dock.titleAction')"
                    :value="settings.dock.titleDoubleClick"
                    :options="
                      TITLE_DOUBLE_CLICK_ACTIONS.map((value) => ({
                        value,
                        label: t(`settings.dock.title.${value}`),
                      }))
                    "
                    @change="(value) => setDock('titleDoubleClick', value)"
                  />
                </div>
              </div>
            </div>
            <div class="space-y-2">
              <h2 class="settings-group-title">{{ t('settings.dock.behavior') }}</h2>
              <div class="settings-group">
                <SettingSwitch
                  id="setting-dock-hide"
                  :label="t('settings.dock.autoHide')"
                  :checked="settings.dock.dockAutoHide"
                  @change="setDock('dockAutoHide', $event)"
                />
                <SettingSwitch
                  id="setting-dock-bounce"
                  :label="t('settings.dock.bounce')"
                  :checked="settings.dock.dockBounce"
                  @change="setDock('dockBounce', $event)"
                />
                <SettingSwitch
                  id="setting-dock-indicators"
                  :label="t('settings.dock.indicators')"
                  :checked="settings.dock.dockIndicators"
                  @change="setDock('dockIndicators', $event)"
                />
              </div>
            </div>
          </section>
          <section v-else-if="tab === 'stage'" class="space-y-5">
            <div
              class="settings-stage-preview"
              :class="{
                'stage-on': settings.stageManager,
                'stage-auto-hide': settings.stageAutoHide,
              }"
              aria-hidden="true"
            >
              <span><AppIcon name="calendar" :size="22" /></span>
              <span><AppIcon name="explore" :size="22" /></span>
              <span><AppIcon name="settings" :size="34" /></span>
            </div>
            <div class="settings-group">
              <SettingSwitch
                id="setting-stage-enable"
                :label="t('stage.manager')"
                :checked="settings.stageManager"
                data-settings-stage-manager
                @change="(value) => save(() => settings.setStageManager(value))"
              />
              <SettingSwitch
                id="setting-stage-hide"
                :label="t('stage.autoHide')"
                :checked="settings.stageAutoHide"
                :disabled="!settings.stageManager"
                data-settings-stage-auto-hide
                @change="(value) => save(() => settings.setStageAutoHide(value))"
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

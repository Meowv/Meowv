<script setup lang="ts">
import WidgetDemo from './WidgetDemo.vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { showToast } from '@/shared/composables/useToast';
import { computed, inject, ref, watch, nextTick } from 'vue';
import type { Translate } from '@/i18n';
import ShortcutGuide from './ShortcutGuide.vue';
import { chapters, shortcutGroups } from '@/i18n/guideChapters';
import { launcherApps } from '@/app/registry';
import { APP_REGISTRY } from '@/domain/systemApps';
import AppIcon from '@/shared/icons/AppIcon.vue';
import { guideKey, awards, steps } from './useGuide';
const { t } = defineProps<{ t: Translate }>();
const tour = inject(guideKey)!;
const { state, ready } = tour;
const apps = launcherApps().filter((a) => a.windowId !== 'guide');
const latest = computed(() => apps.filter((a) => !state.value.known.includes(a.id)));
function acknowledge() {
  state.value.known = apps.map((a) => a.id);
}
const content = ref<HTMLElement>();
const { query, searching } = tour;
const root = ref<HTMLElement>();
const {
  state: sidebar,
  sidebarVisible,
  drawerVisible,
  sidebarId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'guide', root, menu: t, narrowWidth: 700 });
const mobileSearch = ref<HTMLElement>();
const confirming = ref(false);
const selected = ref('');
watch(
  [ready, tour.front],
  ([loaded, front]) => {
    if (!loaded) {
      confirming.value = false;
      selected.value = '';
      query.value = '';
      return;
    }
    if (front === 'guide' && !state.value.known.length) acknowledge();
  },
  { immediate: true },
);
const available = computed(() =>
  chapters(t).filter((row) => row[2] === 'apps' || apps.some((a) => a.windowId === row[2])),
);
const shortcuts = computed(() =>
  shortcutGroups(t).filter(
    ([id]) => id === 'desktop' || id === 'apps' || apps.some((a) => a.windowId === id),
  ),
);
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/ctrl\s*\/\s*⌘|⌘|cmd/g, 'ctrl')
    .replace(/\s/g, '');
}
const matches = computed(() => {
  const term = normalize(query.value);
  return shortcuts.value
    .map(([id, label, items]) => ({
      id,
      label,
      items: items.filter((row) => normalize(label + ' ' + row.join(' ')).includes(term)),
    }))
    .filter((group) => group.items.length);
});
const results = computed(() =>
  available.value.filter(
    (row) =>
      normalize(row.join(' ')).includes(normalize(query.value)) ||
      (row[0] === 'tips' && matches.value.length),
  ),
);
const detail = computed(() => chapters(t).find((row) => row[0] === selected.value));
const links: Record<string, string[]> = {
  sound: ['radio'],
  work: ['clock', 'calendar', 'calculator'],
  personal: ['settings'],
  widgets: ['weather'],
  files: ['tools'],
};
const app = (id: string) => APP_REGISTRY.find((a) => a.windowId === id)!;
const read = computed(() => available.value.filter(([id]) => state.value.read.includes(id)).length);
type ChapterId = ReturnType<typeof chapters>[number][0];
const icons: Record<ChapterId, UiIconName> = {
  desktop: 'desktop',
  personal: 'palette',
  widgets: 'layout-grid',
  sound: 'music',
  work: 'notebook',
  files: 'files',
  tools: 'wrench',
  sites: 'globe',
  chat: 'messages',
  camera: 'camera',
  sync: 'cloud-check',
  tips: 'keyboard',
};
const groups = computed(() =>
  [
    ['basic', 'desktop', 'personal', 'widgets'],
    ['services', 'sound', 'work', 'files', 'tools', 'sites', 'chat', 'camera'],
    ['advanced', 'sync', 'tips'],
  ].map(([label, ...ids]) => ({
    label,
    items: available.value.filter(([id]) => ids.includes(id)),
  })),
);
const index = computed(() => available.value.findIndex(([id]) => id === selected.value));
const last = computed(() => available.value.find(([id]) => id === state.value.chapter));
const actions = computed(() =>
  detail.value && selected.value !== 'tips'
    ? [detail.value[2], ...(links[selected.value] ?? [])].filter(
        (id) => id === 'apps' || apps.some((a) => a.windowId === id),
      )
    : [],
);
let listTop = 0;
function select(id: string) {
  if (!selected.value && id) listTop = content.value?.scrollTop ?? 0;
  selected.value = id;
  if (detail.value) state.value.chapter = id;
  confirming.value = false;
  closeDrawer();
  void nextTick(() => {
    if (content.value) content.value.scrollTop = id ? 0 : listTop;
    root.value
      ?.querySelector<HTMLElement>('aside [aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  });
}
function navigate(id: string) {
  query.value = '';
  searching.value = false;
  select(id);
}
watch(
  query,
  () => {
    listTop = 0;
    select('');
  },
  { flush: 'sync' },
);
watch([searching, () => sidebar.narrow], async ([open, narrow]) => {
  if (!open || !narrow) return;
  await nextTick();
  mobileSearch.value?.querySelector('input')?.focus();
});
function keyboard(e: KeyboardEvent) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  const buttons = Array.from(root.value?.querySelectorAll<HTMLButtonElement>('aside button') ?? []);
  const i = buttons.indexOf(e.target as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  buttons[
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? buttons.length - 1
        : (i + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
  ]?.focus();
}
function reset() {
  tour.reset();
  confirming.value = false;
  showToast(t('guide.resetDone'), { kind: 'success' });
}
function setTips(value: boolean) {
  state.value.tipsChosen = true;
  state.value.tips = value;
}
function markRead() {
  if (detail.value && !state.value.read.includes(selected.value))
    state.value.read.push(selected.value);
}
</script>
<template>
  <div
    ref="root"
    class="guide desktop-split"
    :data-sidebar="sidebarVisible"
    :data-narrow="sidebar.narrow ? '' : undefined"
  >
    <div v-if="ready" class="desktop-split-columns desktop-split-columns--collapsible">
      <Transition name="sidebar-scrim"
        ><button
          v-if="drawerVisible"
          class="desktop-sidebar-backdrop"
          tabindex="-1"
          :aria-label="t('common.hideSidebar')"
          @click="closeDrawer"
      /></Transition>
      <aside
        :id="sidebarId"
        class="desktop-sidebar"
        :data-sidebar-motion="sidebar.narrow ? 'drawer' : 'reveal'"
        :inert="!sidebarVisible"
        :aria-label="t('guide.title')"
        @keydown="keyboard"
      >
        <nav class="desktop-nav desktop-app-scroll" v-reveal-scrollbar>
          <DesktopSidebarItem :selected="!selected" @click="navigate('')"
            ><UiIcon name="book-open" :size="18" />{{ t('guide.home') }}</DesktopSidebarItem
          >
          <DesktopSidebarItem
            @click="
              closeDrawer();
              tour.start(Math.max(0, state.resume));
            "
            ><UiIcon name="rocket" :size="18" />{{
              t(state.resume >= 0 ? 'guide.continue' : 'guide.start')
            }}</DesktopSidebarItem
          >
          <template v-for="group in groups" :key="group.label">
            <h3>{{ t('guide.' + group.label) }}</h3>
            <DesktopSidebarItem
              v-for="[id, label] in group.items"
              :key="id"
              :selected="selected === id"
              @click="navigate(id)"
            >
              <UiIcon :name="icons[id]" :size="18" />{{ label
              }}<UiIcon
                v-if="state.read.includes(id)"
                class="check"
                name="confirm"
                :size="15"
                :title="t('guide.readDone')"
              />
            </DesktopSidebarItem>
          </template>
        </nav>
        <footer>
          <DesktopSidebarItem :selected="selected === 'awards'" @click="navigate('awards')"
            ><UiIcon name="trophy" :size="18" />{{ t('guide.awards') }}</DesktopSidebarItem
          >
          <DesktopSidebarItem :selected="selected === 'settings'" @click="navigate('settings')"
            ><UiIcon name="settings" :size="18" />{{ t('guide.settings') }}</DesktopSidebarItem
          >
        </footer>
      </aside>
      <div class="desktop-split-main" :inert="drawerVisible">
        <div
          ref="mobileSearch"
          v-if="sidebar.narrow && (searching || query)"
          class="mobile-search"
          @keydown.esc.stop="
            query = '';
            searching = false;
          "
        >
          <DesktopSearch
            v-model="query"
            :label="t('guide.search')"
            :clear-label="t('common.clearSearch')"
          />
        </div>
        <section class="desktop-app-scroll" ref="content" v-reveal-scrollbar>
          <div class="page" :class="{ reading: selected }">
            <button v-if="selected" class="back" @click="select('')">
              <UiIcon name="chevron-left" :size="16" />{{
                t(query ? 'guide.backResults' : 'guide.back')
              }}
            </button>
            <template v-if="detail">
              <div class="chapter-title">
                <div v-if="selected === 'tips'" class="keyboard">
                  <UiIcon name="keyboard" :size="32" />
                </div>
                <AppIcon v-else :name="app(detail[2]).icon" :size="58" />
                <div>
                  <small>{{ index + 1 }} / {{ available.length }}</small>
                  <h2>{{ detail[1] }}</h2>
                </div>
              </div>
              <WidgetDemo v-if="selected === 'widgets'" :t="t" />
              <ShortcutGuide
                v-if="selected === 'tips'"
                :t="t"
                :groups="
                  matches.length
                    ? matches
                    : shortcuts.map(([id, label, items]) => ({ id, label, items }))
                "
                :filtered="!!query && !!matches.length"
                @open="tour.open"
                @show-all="navigate('tips')"
              />
              <ol v-else>
                <li v-for="(line, i) in detail.slice(3)" :key="line">
                  <b>{{ i + 1 }}</b>{{ line }}
                </li>
              </ol>
              <div class="actions">
                <button
                  v-for="(id, i) in actions"
                  :key="id"
                  :class="{ primary: i === 0 }"
                  @click="tour.open(id)"
                >
                  {{ t(app(id).titleKey) }}<UiIcon name="open-external" :size="15" />
                </button>
                <button v-if="selected === 'files'" @click="tour.sample">
                  {{ t('guide.sample') }}
                </button>
                <button v-if="selected === 'desktop' || selected === 'tips'" @click="tour.train">
                  {{ t('guide.practice') }}
                </button>
                <button v-if="!state.read.includes(selected)" @click="markRead">
                  {{ t('guide.read') }}
                </button>
                <span v-else role="status"
                  ><UiIcon name="confirm" :size="17" />{{ t('guide.readDone') }}</span
                >
              </div>
              <div class="pager">
                <button v-if="index > 0" @click="select(available[index - 1]![0])">
                  <UiIcon name="chevron-left" :size="16" />{{ t('guide.prevChapter') }}
                </button>
                <button
                  v-if="index + 1 < available.length"
                  class="forward"
                  @click="select(available[index + 1]![0])"
                >
                  {{ t('guide.nextChapter') }}<UiIcon name="chevron-right" :size="16" />
                </button>
              </div>
            </template>
            <template v-else-if="selected === 'settings'">
              <h2>{{ t('guide.settings') }}</h2>
              <div class="panel">
                <SettingSwitch :checked="state.tips" :label="t('guide.tips')" @change="setTips" />
              </div>
              <div class="panel">
                <p>{{ t('guide.progress', { n: read, total: available.length }) }}</p>
                <div class="actions">
                  <button @click="tour.start()">{{ t('guide.restart') }}</button>
                  <button v-if="!confirming" @click="confirming = true">
                    {{ t('guide.reset') }}
                  </button>
                </div>
                <div v-if="confirming" role="alert" @keydown.esc.stop="confirming = false">
                  <p>{{ t('guide.resetHint') }}</p>
                  <div class="actions">
                    <button @click="confirming = false">{{ t('common.cancel') }}</button><button
                      class="primary"
                      @click="reset"
                    >
                      {{ t('guide.reset') }}
                    </button>
                  </div>
                </div>
              </div>
            </template>
            <template v-else-if="selected === 'awards'">
              <h2>
                {{ t('guide.awards') }} ·
                {{ awards.filter((id) => state.earned.includes(id)).length }} / {{ awards.length }}
              </h2>
              <div class="cards">
                <div v-for="id in awards" :key="id" class="award">
                  <UiIcon :name="state.earned.includes(id) ? 'award' : 'lock'" :size="22" />{{
                    t('guide.award.' + id)
                  }}
                </div>
              </div>
            </template>
            <template v-else>
              <div v-if="!query" class="banner">
                <div class="hero-copy">
                  <h2>{{ t('guide.headline') }}</h2>
                  <p>{{ t('guide.homeHint') }}</p>
                  <div class="start">
                    <button class="primary" @click="tour.start(Math.max(0, state.resume))">
                      {{ t(state.resume >= 0 ? 'guide.continue' : 'guide.start')
                      }}<UiIcon name="arrow-right" :size="16" />
                    </button>
                    <small v-if="state.resume >= 0">{{
                      t('guide.stepCount', { n: state.resume + 1, total: steps.length })
                    }}</small>
                  </div>
                </div>
                <AppIcon name="guide" :size="100" class="compass" />
              </div>
              <div v-if="latest.length && !query" class="actions">
                <strong>{{ t('guide.new') }}</strong><button
                  v-for="entry in latest"
                  :key="entry.id"
                  @click="tour.open(entry.windowId)"
                >
                  {{ t(entry.titleKey) }}</button
                ><button @click="acknowledge">{{ t('guide.read') }}</button>
              </div>
              <div class="overview" v-if="!query">
                <strong>{{ t('guide.home') }}</strong><small>{{
                  t('guide.progress', { n: read, total: available.length })
                }}</small
                ><progress :aria-label="t('guide.home')" :value="read" :max="available.length" />
              </div>
              <div v-else class="overview">
                <strong>{{ t('guide.results', { n: results.length }) }}</strong>
              </div>
              <button class="resume" v-if="last && !query" @click="select(last[0])">
                {{ t('guide.readOn') }} · {{ last[1] }}<UiIcon name="chevron-right" :size="15" />
              </button>
              <div class="cards">
                <button
                  v-for="[id, label, target, summary] in results"
                  :key="id"
                  class="tile"
                  @click="select(id)"
                >
                  <span v-if="id === 'tips'" class="keyboard"
                    ><UiIcon name="keyboard" :size="26"
                  /></span>
                  <AppIcon v-else :name="app(target).icon" :size="44" /><strong>{{ label }}</strong>
                  <span v-if="state.read.includes(id)" class="check"
                    ><UiIcon name="confirm" :size="15" />{{ t('guide.readDone') }}</span
                  ><UiIcon v-else class="check" name="chevron-right" :size="16" />
                  <small>{{ summary }}</small>
                </button>
              </div>
              <div v-if="!results.length" class="panel">
                <p>{{ t('guide.empty') }}</p>
                <button class="back" @click="query = ''">{{ t('common.clearSearch') }}</button>
              </div>
            </template>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
<style scoped src="./guide.css"></style>

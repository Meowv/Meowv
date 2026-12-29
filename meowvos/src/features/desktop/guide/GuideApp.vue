<script setup lang="ts">
import WidgetDemo from './WidgetDemo.vue';
import { computed, inject, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import { chapters } from '@/i18n/guideChapters';
import { launcherApps } from '@/app/registry';
import { APP_REGISTRY } from '@/domain/systemApps';
import AppIcon from '@/shared/icons/AppIcon.vue';
import { guideKey, awards } from './useGuide';
const { t } = defineProps<{ t: Translate }>();
const tour = inject(guideKey)!;
const { state, ready } = tour;
const apps = launcherApps().filter((a) => a.windowId !== 'guide');
const latest = computed(() => apps.filter((a) => !state.value.known.includes(a.id)));
function acknowledge() {
  state.value.known = apps.map((a) => a.id);
}
const content = ref<HTMLElement>();
const query = ref('');
const selected = ref('');
watch(
  [ready, tour.front],
  ([loaded, front]) => {
    if (!loaded) {
      selected.value = '';
      query.value = '';
      return;
    }
    if (front === 'guide' && !state.value.known.length) acknowledge();
  },
  { immediate: true },
);
const available = chapters.filter(
  (row) => row[2] === 'apps' || apps.some((a) => a.windowId === row[2]),
);
const results = computed(() =>
  available.filter((row) => row.join(' ').toLowerCase().includes(query.value.trim().toLowerCase())),
);
const detail = computed(() => chapters.find((row) => row[0] === selected.value));
const links: Record<string, string[]> = {
  sound: ['radio'],
  work: ['clock', 'calendar', 'calculator'],
  personal: ['settings'],
  widgets: ['weather'],
  files: ['tools'],
};
const app = (id: string) => APP_REGISTRY.find((a) => a.windowId === id)!;
const read = computed(() => available.filter(([id]) => state.value.read.includes(id)).length);
function select(id: string) {
  selected.value = id;
  content.value?.scrollTo?.(0, 0);
  query.value = '';
}
</script>
<template>
  <div class="guide" v-if="ready">
    <aside>
      <button :class="{ active: !selected }" @click="select('')">{{ t('guide.home') }}</button>
      <button
        v-for="[id, label, target] in available"
        :key="id"
        :class="{ active: selected === id }"
        @click="select(id)"
      >
        <AppIcon :name="app(target).icon" :size="23" />{{ label }}
        <span v-if="state.read.includes(id)">✓</span>
      </button>
      <button :class="{ active: selected === 'awards' }" @click="select('awards')">
        {{ t('guide.awards') }}
      </button>
    </aside>
    <section ref="content" class="desktop-app-scroll">
      <header>
        <button v-if="selected" @click="select('')">‹ {{ t('guide.home') }}</button>
        <input
          v-model="query"
          type="search"
          :aria-label="t('guide.search')"
          :placeholder="t('guide.search')"
          @input="selected = ''"
        />
      </header>
      <template v-if="detail">
        <div class="banner">
          <AppIcon :name="app(detail[2]).icon" :size="68" />
          <h2>{{ detail[1] }}</h2>
        </div>
        <WidgetDemo v-if="selected === 'widgets'" :t="t" />
        <p v-for="(line, i) in detail.slice(3)" :key="line">
          <b>{{ i + 1 }}</b>{{ line }}
        </p>
        <nav>
          <button
            v-for="id in [detail[2], ...(links[selected] ?? [])].filter(
              (id) => id === 'apps' || apps.some((a) => a.windowId === id),
            )"
            :key="id"
            class="action"
            @click="tour.open(id)"
          >
            {{ t(app(id).titleKey) }} ↗
          </button>
          <button v-if="selected === 'files'" @click="tour.sample">{{ t('guide.sample') }}</button>
          <button v-if="selected === 'desktop' || selected === 'tips'" @click="tour.train">
            {{ t('guide.practice') }}
          </button>
          <button v-if="!state.read.includes(selected)" @click="state.read.push(selected)">
            {{ t('guide.read') }}
          </button>
          <span v-else>✓ {{ t('guide.readDone') }}</span>
        </nav>
      </template>
      <template v-else-if="selected === 'awards'">
        <h2>{{ t('guide.awards') }}</h2>
        <div class="grid-list">
          <div
            v-for="id in awards"
            :key="id"
            class="tile"
            :class="{ muted: !state.earned.includes(id) }"
          >
            <span>{{ state.earned.includes(id) ? '✓' : '○' }}</span>{{ t('guide.award.' + id) }}
          </div>
        </div>
      </template>
      <template v-else>
        <div v-if="!query" class="banner">
          <AppIcon name="guide" :size="64" />
          <div>
            <h2>{{ t('guide.title') }}</h2>
            <small>{{ t('guide.progress', { n: read, total: available.length }) }}</small>
            <progress :value="read" :max="available.length" />
          </div>
          <button @click="tour.start(Math.max(0, state.resume))">
            {{ t(state.resume >= 0 ? 'guide.continue' : 'guide.start') }}
          </button>
        </div>
        <nav v-if="latest.length && !query">
          <strong>{{ t('guide.new') }}</strong>
          <button v-for="entry in latest" :key="entry.id" @click="tour.open(entry.windowId)">
            <AppIcon :name="entry.icon" :size="24" />{{ t(entry.titleKey) }}
          </button>
          <button @click="acknowledge">{{ t('guide.read') }}</button>
        </nav>
        <div class="grid-list">
          <button
            class="tile"
            v-for="[id, label, target, summary] in results"
            :key="id"
            @click="select(id)"
          >
            <AppIcon :name="app(target).icon" :size="42" /><strong>{{ label }}</strong
            ><span>{{ state.read.includes(id) ? '✓' : '›' }}</span>
            <small>{{ summary }}</small>
          </button>
        </div>
        <p v-if="!results.length">{{ t('guide.empty') }}</p>
        <footer>
          <button @click="select('awards')">{{ t('guide.awards') }} ›</button
          ><label><input type="checkbox" v-model="state.tips" /> {{ t('guide.tips') }}</label>
        </footer>
      </template>
    </section>
  </div>
</template>
<style scoped>
.guide {
  display: flex;
  height: 100%;
  color: var(--text);
  font-size: 14px;
  container-type: inline-size;
}
aside,
section {
  overflow: auto;
  padding: 16px;
}
aside {
  width: 212px;
  background: #8881;
  flex: none;
}
section {
  flex: 1;
  min-width: 0;
  padding: clamp(14px, 3cqw, 30px);
}
button,
input[type='search'],
.tile {
  border-radius: 11px;
  padding: 9px 12px;
  background: #8882;
}
button,
.tile,
p,
header,
nav,
footer,
.banner {
  display: flex;
  align-items: center;
  gap: 10px;
}
button {
  cursor: pointer;
  text-align: left;
}
aside button {
  width: 100%;
  margin-bottom: 3px;
  background: transparent;
  padding: 8px;
}
button:hover,
.active {
  background: var(--meowv-os-selected);
}
header,
footer,
nav,
.banner {
  flex-wrap: wrap;
  justify-content: space-between;
  margin-bottom: 16px;
}
input[type='search'] {
  margin-left: auto;
  max-width: 100%;
  width: 240px;
}
h2 {
  font-size: clamp(20px, 3.5cqw, 29px);
  font-weight: 650;
  letter-spacing: -0.03em;
}
.banner {
  background:
    radial-gradient(circle at 90% 0%, #909aff, transparent 60%),
    linear-gradient(125deg, #144681, #46388f);
  color: white;
  border-radius: 20px;
  padding: 22px;
  gap: 16px;
  justify-content: flex-start;
}
.banner button {
  background: white;
  color: #223466;
  margin-left: auto;
  border-radius: 22px;
  padding: 10px 18px;
}
progress {
  display: block;
  height: 6px;
  margin-top: 6px;
  accent-color: #95e4ff;
}
.grid-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
  gap: 12px;
  margin: 14px 0;
}
.tile {
  padding: 16px;
  flex-wrap: wrap;
  border-radius: 16px;
  align-content: flex-start;
  transition: background 0.18s ease;
  border: 1px solid #8882;
  background: #8881;
}
.tile small {
  width: 100%;
  opacity: 0.8;
  line-height: 1.6;
  font-size: 13px;
}
span {
  margin-left: auto;
  color: var(--accent);
}
.muted {
  opacity: 0.58;
}
p {
  line-height: 1.8;
  padding: 12px 0;
  align-items: baseline;
}
b {
  color: var(--accent);
  padding: 0 8px;
}
nav {
  margin-top: 20px;
  justify-content: flex-start;
}
.action {
  background: var(--accent);
  color: white;
}
@container (max-width:670px) {
  aside {
    display: none;
  }
  .banner button {
    margin-left: 0;
  }
}
</style>

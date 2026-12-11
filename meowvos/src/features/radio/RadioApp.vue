<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useMediaStore } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import type { Translate } from '@/i18n';
import type { RadioStation } from './services/directory';
import RadioScopePicker from './components/RadioScopePicker.vue';
import RadioStationList from './components/RadioStationList.vue';
import RadioStationCard from './components/RadioStationCard.vue';
import RadioPlayerBar from './components/RadioPlayerBar.vue';
import { useRadioStore } from './store';
import { usePreferencesStore } from '@/features/preferences';

const props = defineProps<{ t: Translate }>();
const settings = usePreferencesStore();
const store = useRadioStore();
const media = useMediaStore();
const {
  scope,
  resolvedScope,
  countries,
  countriesLoading,
  countriesError,
  stations,
  loading,
  error,
  order,
  currentStation,
  playing,
} = storeToRefs(store);
const { phase, canPrevious, canNext, volume, muted, errorCode } = storeToRefs(media);
const language = computed(() => settings.language);
const view = ref<'list' | 'cards'>('list');
const cardIndex = ref(0);

const focused = computed<RadioStation | null>(() => stations.value[cardIndex.value] ?? null);
const hasMore = computed(() => store.nextOffset !== null);
const currentUuid = computed(() => (media.item?.source === 'radio' ? media.item.id : null));

watch(
  () => currentUuid.value,
  (uuid) => {
    const index = uuid ? stations.value.findIndex((station) => station.uuid === uuid) : -1;
    if (index >= 0) cardIndex.value = index;
  },
);

watch(errorCode, (code) => {
  if (!code || media.item?.source !== 'radio') return;
  const key = `radio.error.${code}`;
  const message = props.t(key);
  showToast(message === key ? props.t('radio.failed') : message, {
    kind: 'error',
    key: `radio-${code}`,
  });
});

function selectScope(next: Parameters<typeof store.setScope>[0]) {
  void store.setScope(next);
}

function expandCountries() {
  void store.loadCountries();
}

async function playStation(station: RadioStation) {
  const isCurrent = station.uuid === currentUuid.value;
  if (isCurrent) {
    await media.toggle();
    return;
  }
  await store.playStation(station);
}

function toggleFocused() {
  if (!focused.value) return;
  void playStation(focused.value);
}

function stepCard(delta: number) {
  if (!stations.value.length) return;
  cardIndex.value = (cardIndex.value + delta + stations.value.length) % stations.value.length;
}

function cardKeys(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    stepCard(-1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    stepCard(1);
  }
}

onMounted(() => {
  // 重新打开窗口时保留已加载的目录与当前范围，不重复请求。
  if (!stations.value.length) void store.load();
});
</script>

<template>
  <div class="radio-app">
    <aside class="radio-sidebar">
      <h1>{{ t('radio.title') }}</h1>
      <RadioScopePicker
        :scope="scope"
        :resolved-scope="resolvedScope"
        :countries="countries"
        :loading="countriesLoading"
        :error="countriesError"
        :language="language"
        :t="t"
        @select="selectScope"
        @expand="expandCountries"
      />
      <div class="radio-order" role="group" :aria-label="t('radio.order')">
        <button
          type="button"
          :class="{ 'is-active': order === 'sequential' }"
          @click="store.setOrder('sequential')"
        >
          {{ t('radio.order.sequential') }}
        </button>
        <button
          type="button"
          :class="{ 'is-active': order === 'shuffle' }"
          @click="store.setOrder('shuffle')"
        >
          {{ t('radio.order.shuffle') }}
        </button>
      </div>
      <p class="radio-count">{{ t('radio.stationCount', { count: stations.length }) }}</p>
    </aside>

    <section class="radio-main">
      <header class="radio-toolbar">
        <span class="radio-heading">
          {{ t('radio.title') }}
          <small v-if="loading">{{ t('radio.loading') }}</small>
        </span>
        <div class="radio-view" role="group">
          <button
            type="button"
            :class="{ 'is-active': view === 'list' }"
            :aria-label="t('radio.list')"
            :aria-pressed="view === 'list'"
            @click="view = 'list'"
          >
            <UiIcon name="list" :size="16" />
          </button>
          <button
            type="button"
            :class="{ 'is-active': view === 'cards' }"
            :aria-label="t('radio.cards')"
            :aria-pressed="view === 'cards'"
            @click="view = 'cards'"
          >
            <UiIcon name="layout-grid" :size="16" />
          </button>
        </div>
      </header>

      <div class="radio-body">
        <RadioStationList
          v-if="view === 'list'"
          :stations="stations"
          :current-uuid="currentUuid"
          :phase="phase"
          :loading="loading"
          :error="error"
          :has-more="hasMore"
          :t="t"
          @play="playStation"
          @retry="store.load()"
          @more="store.loadMore()"
        />
        <div v-else class="radio-card-view" tabindex="0" @keydown="cardKeys">
          <RadioStationCard
            :station="focused"
            :phase="phase"
            :playing="playing && focused?.uuid === currentUuid"
            :t="t"
            @play="toggleFocused"
            @previous="stepCard(-1)"
            @next="stepCard(1)"
          />
        </div>
      </div>
    </section>

    <RadioPlayerBar
      :station="currentStation"
      :phase="phase"
      :can-previous="canPrevious"
      :can-next="canNext"
      :volume="volume"
      :muted="muted"
      :t="t"
      @toggle="media.toggle()"
      @previous="media.previous()"
      @next="media.next()"
      @update:volume="media.setVolume($event)"
      @toggle-mute="media.toggleMute()"
    />
  </div>
</template>

<style scoped>
.radio-app {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--surface);
  color: var(--text);
}

.radio-sidebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 10px;
  border-inline-end: 1px solid var(--meowv-os-divider);
  background: light-dark(rgb(248 250 253 / 72%), rgb(21 26 36 / 52%));
  min-height: 0;
}

.radio-sidebar h1 {
  margin: 0 8px 8px;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.radio-order {
  display: flex;
  gap: 2px;
  margin: 6px 8px 0;
  padding: 2px;
  border-radius: 9px;
  background: var(--meowv-os-input-bg);
}

.radio-order button {
  flex: 1;
  padding: 5px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  cursor: pointer;
}

.radio-order button.is-active {
  background: var(--meowv-os-raised);
  color: var(--text);
  box-shadow: 0 1px 3px light-dark(rgb(20 32 50 / 12%), rgb(0 0 0 / 30%));
}

.radio-count {
  margin: auto 8px 0;
  color: var(--text-subtle);
  font-size: 11px;
}

.radio-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.radio-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--meowv-os-divider);
}

.radio-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}

.radio-heading small {
  color: var(--text-subtle);
  font-size: 11px;
  font-weight: 400;
}

.radio-view {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--meowv-os-input-bg);
}

.radio-view button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.radio-view button.is-active {
  background: var(--meowv-os-raised);
  color: var(--text);
}

.radio-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-top: 10px;
}

.radio-card-view {
  display: grid;
  place-items: center;
  min-height: 100%;
  outline: none;
}

.radio-card-view:focus-visible {
  box-shadow: inset 0 0 0 2px var(--meowv-os-focus);
}

.radio-player {
  grid-column: 1 / -1;
}

@media (max-width: 640px) {
  .radio-app {
    grid-template-columns: minmax(0, 1fr);
  }

  .radio-sidebar {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    border-inline-end: 0;
    border-bottom: 1px solid var(--meowv-os-divider);
    padding: 8px 10px;
  }

  .radio-sidebar h1,
  .radio-count {
    display: none;
  }

  .radio-order {
    margin: 0;
  }
}
</style>

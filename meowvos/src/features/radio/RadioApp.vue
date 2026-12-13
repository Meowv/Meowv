<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import {
  MediaAppLayout,
  MediaContentState,
  mediaErrorMessage,
  useMediaSource,
  useMediaStore,
} from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import { countryName, type RadioStation } from './services/directory';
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
const source = useMediaSource('radio');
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
} = storeToRefs(store);
const { phase, canPrevious, canNext, navigationError, navigationPending, navigationDirection } =
  source;
const { volume, muted } = storeToRefs(media);
const language = computed(() => settings.language);
const view = ref<'list' | 'cards'>('cards');
const cardIndex = ref(0);
const direction = ref(1);
const focused = computed<RadioStation | null>(() => stations.value[cardIndex.value] ?? null);
const hasMore = computed(() => store.nextOffset !== null);
const currentUuid = computed(() => source.item.value?.id ?? null);
const heading = computed(() =>
  resolvedScope.value.mode === 'country'
    ? props.t('radio.regionTitle', {
        region: countryName(resolvedScope.value.countryCode, language.value),
      })
    : props.t('radio.scope.global'),
);
watch(currentUuid, (uuid) => {
  const index = stations.value.findIndex((station) => station.uuid === uuid);
  if (index >= 0) cardIndex.value = index;
});
watch(
  () => stations.value.length,
  (length) => {
    cardIndex.value = Math.min(cardIndex.value, Math.max(0, length - 1));
  },
);
function selectScope(next: Parameters<typeof store.setScope>[0]) {
  cardIndex.value = 0;
  void store.setScope(next);
}
function setView(next: 'list' | 'cards') {
  if (next === 'cards') {
    const index = stations.value.findIndex((station) => station.uuid === currentUuid.value);
    if (index >= 0) cardIndex.value = index;
  }
  view.value = next;
}
async function playStation(station: RadioStation) {
  if (station.uuid === currentUuid.value) await source.toggle();
  else await store.playStation(station);
}
function togglePlay() {
  if (!source.owns.value && !source.busy.value && view.value === 'cards' && focused.value) {
    void store.playStation(focused.value);
  } else void source.toggleSource();
}
async function stepCard(delta: number) {
  direction.value = delta;
  const target = cardIndex.value + delta;
  if (target < 0) return;
  if (target >= stations.value.length && hasMore.value && !loading.value) await store.loadMore();
  if (target < stations.value.length) cardIndex.value = target;
}
function cardKeys(event: KeyboardEvent) {
  if (
    (event.target as HTMLElement).closest('button,input,textarea') ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    void stepCard(event.key === 'ArrowRight' ? 1 : -1);
  }
}
onMounted(() => {
  if (!stations.value.length && !loading.value) void store.load();
});
</script>
<template>
  <MediaAppLayout :loading="loading">
    <template #sidebar>
      <RadioScopePicker
        :scope="scope"
        :resolved-scope="resolvedScope"
        :countries="countries"
        :loading="countriesLoading"
        :error="countriesError"
        :language="language"
        :t="t"
        @select="selectScope"
        @expand="store.loadCountries()"
      />
    </template>
    <template #toolbar>
      <div class="radio-heading">
        <strong>{{ heading }}</strong><small>{{
          t('radio.stationCount', { count: stations.length })
        }}</small>
      </div>
      <div class="radio-tools">
        <div
          class="radio-order"
          role="group"
          :aria-label="t('radio.order')"
          :title="order === 'shuffle' ? t('radio.shuffleHint') : t('radio.order')"
        >
          <button
            v-for="mode in ['sequential', 'shuffle'] as const"
            :key="mode"
            type="button"
            :aria-pressed="order === mode"
            @click="store.setOrder(mode)"
          >
            {{ t('radio.order.' + mode) }}
          </button>
        </div>
        <div class="radio-view" role="group" :aria-label="t('radio.view')">
          <button
            type="button"
            :aria-label="t('radio.list')"
            :aria-pressed="view === 'list'"
            @click="setView('list')"
          >
            <UiIcon name="list" :size="16" />
          </button>
          <button
            type="button"
            :aria-label="t('radio.cards')"
            :aria-pressed="view === 'cards'"
            @click="setView('cards')"
          >
            <UiIcon name="layout-grid" :size="16" />
          </button>
        </div>
      </div>
    </template>
    <div class="radio-body">
      <RadioStationList
        v-if="view === 'list'"
        :stations="stations"
        :current-uuid="currentUuid"
        :phase="phase"
        :loading="loading"
        :error="error"
        :has-more="hasMore"
        :language="language"
        :t="t"
        @play="playStation"
        @retry="store.load()"
        @more="store.loadMore()"
      />
      <MediaContentState
        v-else-if="!stations.length"
        :kind="error ? 'error' : loading ? 'loading' : 'empty'"
        :title="
          error
            ? mediaErrorMessage('radio', error, t)
            : loading
              ? t('radio.loading')
              : t('radio.empty')
        "
        :action-label="error ? t('radio.retry') : undefined"
        @action="store.load()"
      />
      <div v-else class="radio-card-view" tabindex="0" @keydown="cardKeys">
        <p class="radio-position" role="status">
          {{ loading ? t('radio.loading') : cardIndex + 1 + ' / ' + stations.length }}
        </p>
        <RadioStationCard
          :station="focused"
          :phase="focused?.uuid === currentUuid ? phase : 'idle'"
          :can-previous="cardIndex > 0"
          :can-next="cardIndex < stations.length - 1 || hasMore"
          :language="language"
          :direction="direction"
          :t="t"
          @play="focused && playStation(focused)"
          @previous="stepCard(-1)"
          @next="stepCard(1)"
        />
        <p v-if="error" class="radio-inline-error" role="status">
          {{ mediaErrorMessage('radio', error, t) }}
          <button type="button" @click="store.loadMore()">{{ t('radio.retry') }}</button>
        </p>
      </div>
    </div>
    <template #player>
      <p v-if="navigationError" class="radio-inline-error" role="status">
        {{ t('media.' + navigationError) }}
        <button
          type="button"
          @click="navigationDirection === 'previous' ? source.previous() : source.next()"
        >
          {{ t('radio.retry') }}
        </button>
      </p>
      <RadioPlayerBar
        :navigation-pending="navigationPending"
        :station="currentStation"
        :error-code="source.errorCode.value"
        :phase="phase"
        :can-previous="canPrevious"
        :can-next="canNext"
        :volume="volume"
        :muted="muted"
        :t="t"
        @toggle="togglePlay"
        @previous="source.previous()"
        @next="source.next()"
        @update:volume="media.setVolume($event)"
        @toggle-mute="media.toggleMute()"
      />
    </template>
  </MediaAppLayout>
</template>
<style scoped>
.radio-body {
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px 0 12px;
  box-sizing: border-box;
}
.radio-heading {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.radio-heading strong {
  font-size: clamp(17px, 2.35cqw, 22px);
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.radio-heading small {
  color: var(--text-muted);
  font-size: 11px;
}
.radio-tools,
.radio-order,
.radio-view {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: none;
}
.radio-tools {
  gap: 8px;
}
.radio-order,
.radio-view {
  padding: 2px;
  border-radius: 9px;
  background: var(--meowv-os-input-bg);
}
.radio-order button,
.radio-view button {
  display: grid;
  place-items: center;
  min-width: 28px;
  min-height: 28px;
  padding: 4px 7px;
  border: 0;
  border-radius: 7px;
  color: var(--text-muted);
  background: transparent;
  font-size: 11px;
  cursor: pointer;
}
button[aria-pressed='true'] {
  background: var(--meowv-os-raised);
  color: var(--text);
}
.radio-card-view {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: 100%;
  padding: 0 var(--media-inset);
  container: radio-cards / size;
}
.radio-position {
  margin: 0 0 8px;
  text-align: center;
  color: var(--text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.radio-card-view:focus-visible {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
.radio-inline-error {
  margin: 0;
  padding: 6px 16px;
  font-size: 11px;
  color: var(--text-muted);
}
.radio-inline-error button {
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-decoration: underline;
}
@container media-app (max-width:460px) {
  .radio-order button {
    padding: 4px;
  }
  .radio-tools {
    gap: 4px;
  }
  .radio-heading small {
    display: none;
  }
}
</style>

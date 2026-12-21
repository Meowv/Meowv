<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import {
  MediaAppLayout,
  mediaSidebarState,
  mediaSidebarViewCommand,
  useMediaSource,
  useMediaStore,
} from '@/features/media';
import { useWindowCommands } from '@/shared/windows/commands';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';

import type { Translate } from '@/i18n';
import type { RadioScope } from './queue';
import { stationRows, stationSubtitle } from './format';
import { countryName, type RadioStation } from './services/directory';
import RadioScopePicker from './components/RadioScopePicker.vue';
import RadioStationList from './components/RadioStationList.vue';

import RadioPlayerBar from './components/RadioPlayerBar.vue';
import { useRadioStore } from './store';
import { usePreferencesStore } from '@/features/preferences';
const props = defineProps<{ t: Translate; isForeground?: () => boolean }>();
const settings = usePreferencesStore();
const store = useRadioStore();
const media = useMediaStore();
const source = useMediaSource('radio');
const sidebar = mediaSidebarState('radio');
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
const rows = computed(() => stationRows(stations.value, language.value, props.t));
const currentSubtitle = computed(() => {
  const station = currentStation.value;
  if (!station) return '';
  return (
    rows.value.find((row) => row.station.uuid === station.uuid)?.subtitle ??
    stationSubtitle(station, language.value)
  );
});
const hasMore = computed(() => store.nextOffset !== null);
const currentUuid = computed(() => source.item.value?.id ?? null);
const heading = computed(() =>
  resolvedScope.value.mode === 'country'
    ? props.t('radio.regionTitle', {
        region: countryName(resolvedScope.value.countryCode, language.value),
      })
    : props.t('radio.scope.global'),
);
useWindowCommands(
  () => [mediaSidebarViewCommand('radio', props.t)],
  () => {
    const current = resolvedScope.value;
    return current.mode === 'country' ? current.mode + ':' + current.countryCode : current.mode;
  },
);
async function playStation(station: RadioStation) {
  if (station.uuid === currentUuid.value) await source.toggle();
  else await store.playStation(station);
}
function selectScope(scope: RadioScope) {
  store.setScope(scope);
  sidebar.closeDrawer();
}
onMounted(() => {
  void store.loadCountries();
  if (!stations.value.length && !loading.value) void store.load();
});
</script>
<template>
  <MediaAppLayout
    app="radio"
    :is-foreground="isForeground"
    :loading="loading"
    :artwork="currentStation?.iconUrl"
    :media-id="currentStation?.uuid"
    live
    :t="t"
  >
    <template #sidebar>
      <RadioScopePicker
        :scope="scope"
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
      <strong class="radio-heading">{{ heading }}</strong>
    </template>
    <div
      v-reveal-scrollbar
      class="radio-body desktop-app-scroll"
      :key="resolvedScope.mode === 'country' ? resolvedScope.countryCode : resolvedScope.mode"
    >
      <RadioStationList
        :rows="rows"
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
        :subtitle="currentSubtitle"
        :error-code="source.errorCode.value"
        :phase="phase"
        :can-previous="canPrevious"
        :can-next="canNext"
        :volume="volume"
        :muted="muted"
        :t="t"
        @toggle="source.toggleSource()"
        :order="order"
        @order="store.setOrder"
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
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding: 4px 0 12px;
  box-sizing: border-box;
}
.radio-heading {
  font-size: clamp(17px, 2.35cqw, 22px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.radio-inline-error {
  margin: 0;
  padding: 6px 16px;
  font-size: var(--text-micro-size);
  color: var(--text-muted);
}
.radio-inline-error button {
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-decoration: underline;
}
</style>

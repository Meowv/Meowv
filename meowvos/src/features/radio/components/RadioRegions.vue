<script setup lang="ts">
import { computed, ref } from 'vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import type { Translate } from '@/i18n';
import type { RadioCountry } from '../services/directory';
import { countryName } from '../services/directory';
const props = defineProps<{
  countries: readonly RadioCountry[];
  language: string;
  activeCountry?: string;
  loading: boolean;
  error?: string;
  t: Translate;
}>();
const emit = defineEmits<{ select: [code: string]; retry: [] }>();
const query = ref('');
const priority = ['CN', 'HK', 'MO', 'TW'];
const countryOptions = computed(() =>
  props.countries
    .map((country) => {
      const code = country.code;
      const label = countryName(code, props.language);
      const index = priority.indexOf(code);
      return {
        ...country,
        label,
        rank: index < 0 ? priority.length : index,
        keywords: [
          label,
          code,
          countryName(code, 'en'),
          countryName(code, 'zh'),
          index >= 0 ? '中国 China' : '',
        ]
          .join(' ')
          .toLowerCase(),
      };
    })
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, props.language)),
);
const options = computed(() => {
  const term = query.value.trim().toLowerCase();
  return countryOptions.value.filter((c) => c.keywords.includes(term));
});
</script>
<template>
  <div class="radio-scope-panel">
    <DesktopSearch
      v-model="query"
      @keydown="
        (event) => {
          if (event.key === 'Enter' && !event.isComposing && options[0])
            emit('select', options[0].code);
        }
      "
      :label="t('radio.scope.search')"
      :clear-label="t('common.clearSearch')"
    />
    <p v-if="loading" class="radio-scope-note">{{ t('radio.scope.loading') }}</p>
    <p v-else-if="error" class="radio-scope-note radio-scope-error">
      {{ t('radio.scope.failed') }}
      <button type="button" @click="emit('retry')">{{ t('radio.retry') }}</button>
    </p>
    <p v-else-if="!options.length" class="radio-scope-note">{{ t('radio.scope.empty') }}</p>
    <ul v-else v-reveal-scrollbar class="radio-scope-list desktop-app-scroll" :key="query">
      <li v-for="country in options" :key="country.code">
        <button
          type="button"
          class="radio-scope-country"
          :aria-pressed="country.code === activeCountry"
          :class="{ 'is-active': country.code === activeCountry }"
          @click="emit('select', country.code)"
        >
          <span :title="country.label">{{ country.label }}</span>
          <small>{{ country.stations }}</small>
        </button>
      </li>
    </ul>
  </div>
</template>
<style scoped>
.radio-scope-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  gap: 6px;
  --desktop-search-height: 34px;
}

.radio-scope-list {
  grid-template-columns: minmax(0, 1fr);
  overflow: hidden auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  display: grid;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.radio-scope-country {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--text-control-size);
  cursor: pointer;
}

.radio-scope-country:hover,
.radio-scope-country.is-active {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.radio-scope-country small {
  color: var(--text-subtle);
  flex: none;
  font-variant-numeric: tabular-nums;
}

.radio-scope-note {
  margin: 0;
  padding: 8px;
  color: var(--text-muted);
  font-size: var(--text-control-size);
}

.radio-scope-error {
  color: var(--meowv-os-danger);
}

.radio-scope-panel:not(.inline) {
  max-height: min(340px, 50vh);
  width: min(245px, 72vw);
}
.radio-scope-country span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.radio-scope-country:focus-visible {
  background: var(--meowv-os-focus);
  color: var(--text);
}
</style>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { UiIcon } from '@/shared/icons';
import PickerPopover from '@/shared/ui/PickerPopover.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import type { Translate } from '@/i18n';
import type { RadioCountry } from '../services/directory';
import { countryName } from '../services/directory';
import type { RadioScope } from '../queue';

const props = defineProps<{
  scope: RadioScope;
  resolvedScope: RadioScope;
  countries: readonly RadioCountry[];
  loading: boolean;
  error?: string;
  language: string;
  t: Translate;
}>();
const emit = defineEmits<{ select: [scope: RadioScope]; expand: [] }>();
const open = ref(false);
const query = ref('');
const trigger = ref<HTMLButtonElement>();
const panelId = useId();
function close(restore: boolean) {
  open.value = false;
  if (restore) trigger.value?.focus({ preventScroll: true });
}
const countryOptions = computed(() =>
  props.countries
    .map((country) => ({ ...country, label: countryName(country.code, props.language) }))
    .sort((a, b) => a.label.localeCompare(b.label, props.language)),
);
const options = computed(() => {
  const term = query.value.trim().toLowerCase();
  return countryOptions.value.filter(
    (country) =>
      !term ||
      country.label.toLowerCase().includes(term) ||
      country.code.toLowerCase().includes(term),
  );
});
const activeCountry = computed(() =>
  props.scope.mode === 'country' ? props.scope.countryCode : undefined,
);

function toggle() {
  open.value = !open.value;
  if (open.value) emit('expand');
}

function choose(scope: RadioScope) {
  close(true);
  emit('select', scope);
}
</script>

<template>
  <nav class="radio-scope" :aria-label="t('radio.scope')">
    <button
      type="button"
      class="radio-scope-option"
      :class="{ 'is-active': scope.mode === 'auto' }"
      @click="choose({ mode: 'auto' })"
    >
      <UiIcon name="current-location" :size="16" />
      <span class="radio-auto-label"
        >{{ t('radio.scope.auto')
        }}<small>{{
          resolvedScope.mode === 'country'
            ? countryName(resolvedScope.countryCode, language)
            : t('radio.scope.global')
        }}</small></span
      >
    </button>
    <button
      type="button"
      class="radio-scope-option"
      :class="{ 'is-active': scope.mode === 'global' }"
      @click="choose({ mode: 'global' })"
    >
      <UiIcon name="radio" :size="16" />
      <span>{{ t('radio.scope.global') }}</span>
    </button>
    <button
      type="button"
      class="radio-scope-option"
      :class="{ 'is-active': scope.mode === 'country', 'is-open': open }"
      ref="trigger"
      :aria-controls="panelId"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click="toggle"
    >
      <UiIcon name="map" :size="16" />
      <span>
        {{ activeCountry ? countryName(activeCountry, language) : t('radio.scope.country') }}
      </span>
      <UiIcon name="chevron-down" :size="14" class="radio-scope-caret" />
    </button>

    <PickerPopover
      v-if="trigger"
      :open="open"
      :anchor="trigger"
      :id="panelId"
      :label="t('radio.scope.country')"
      focus-panel
      @close="close"
    >
      <div class="radio-scope-panel">
        <DesktopSearch
          v-model="query"
          :label="t('radio.scope.search')"
          :clear-label="t('common.clearSearch')"
        />
        <p v-if="loading" class="radio-scope-note">{{ t('radio.loading') }}</p>
        <p v-else-if="error" class="radio-scope-note radio-scope-error">
          {{ t('radio.scope.failed') }}
          <button type="button" @click="emit('expand')">{{ t('radio.retry') }}</button>
        </p>
        <p v-else-if="!options.length" class="radio-scope-note">{{ t('radio.scope.empty') }}</p>
        <ul v-else class="radio-scope-list">
          <li v-for="country in options" :key="country.code">
            <button
              type="button"
              class="radio-scope-country"
              :class="{ 'is-active': country.code === activeCountry }"
              @click="choose({ mode: 'country', countryCode: country.code })"
            >
              <span>{{ country.label }}</span>
              <small>{{ country.stations }}</small>
            </button>
          </li>
        </ul>
      </div>
    </PickerPopover>
  </nav>
</template>

<style scoped>
.radio-scope {
  position: relative;
  display: grid;
  gap: 2px;
  padding: 8px 6px;
}

.radio-scope-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 13px;
  text-align: start;
  cursor: pointer;
}

.radio-scope-option span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-scope-option:hover,
.radio-scope-option.is-open {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.radio-scope-option.is-active {
  background: var(--meowv-os-selected);
  color: var(--text);
  font-weight: 600;
}

.radio-scope-caret {
  transition: transform 140ms ease;
}

.radio-scope-option.is-open .radio-scope-caret {
  transform: rotate(180deg);
}

.radio-scope-panel {
  display: grid;
  gap: 6px;
  max-height: 320px;
  overflow: auto;
}

.radio-scope-list {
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
  font-size: 12px;
  cursor: pointer;
}

.radio-scope-country:hover,
.radio-scope-country.is-active {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.radio-scope-country small {
  color: var(--text-subtle);
  font-variant-numeric: tabular-nums;
}

.radio-scope-note {
  margin: 0;
  padding: 8px;
  color: var(--text-muted);
  font-size: 12px;
}

.radio-scope-error {
  color: var(--meowv-os-danger);
}

.radio-auto-label {
  display: grid;
  gap: 1px;
}
.radio-auto-label small {
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 400;
}
.radio-scope-panel button:focus-visible,
.radio-scope-option:focus-visible {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 1px;
}
@container media-app (max-width:720px) {
  .radio-scope {
    display: flex;
    padding: 5px 10px;
    overflow-x: auto;
  }
  .radio-scope-option {
    min-height: 36px;
    flex: none;
    padding: 4px 8px;
    font-size: 12px;
  }
  .radio-auto-label {
    display: flex;
    align-items: baseline;
    gap: 5px;
  }
}
</style>

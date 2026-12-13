<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { UiIcon } from '@/shared/icons';
import PickerPopover from '@/shared/ui/PickerPopover.vue';
import RadioRegions from './RadioRegions.vue';
import type { Translate } from '@/i18n';
import type { RadioCountry } from '../services/directory';
import { countryName } from '../services/directory';
import type { RadioScope } from '../queue';

const props = defineProps<{
  scope: RadioScope;

  countries: readonly RadioCountry[];
  loading: boolean;
  error?: string;
  language: string;
  t: Translate;
}>();
const emit = defineEmits<{ select: [scope: RadioScope]; expand: [] }>();
const open = ref(false);

const trigger = ref<HTMLButtonElement>();
const panelId = useId();
function close(restore: boolean) {
  open.value = false;
  if (restore) trigger.value?.focus({ preventScroll: true });
}
const activeCountry = computed(() =>
  props.scope.mode === 'country' ? props.scope.countryCode : undefined,
);

const regions = computed(() => ({
  countries: props.countries,
  language: props.language,
  loading: props.loading,
  error: props.error,
  t: props.t,
  activeCountry: activeCountry.value,
}));
function selectCountry(countryCode: string) {
  choose({ mode: 'country', countryCode });
}
function toggle() {
  open.value = !open.value;
  if (open.value) emit('expand');
}

function choose(scope: RadioScope) {
  close(open.value);
  emit('select', scope);
}
</script>

<template>
  <nav class="media-nav radio-scope" :aria-label="t('radio.scope')">
    <button
      type="button"
      class="media-nav-item radio-scope-option"
      :aria-pressed="scope.mode === 'auto'"
      :class="{ 'is-active': scope.mode === 'auto' }"
      @click="choose({ mode: 'auto' })"
    >
      <UiIcon name="current-location" :size="16" />
      <span>{{ t('radio.scope.auto') }}</span>
    </button>
    <button
      type="button"
      class="media-nav-item radio-scope-option"
      :class="{ 'is-active': scope.mode === 'global' }"
      :aria-pressed="scope.mode === 'global'"
      @click="choose({ mode: 'global' })"
    >
      <UiIcon name="globe" :size="16" />
      <span>{{ t('radio.scope.global') }}</span>
    </button>
    <button
      type="button"
      class="media-nav-item radio-scope-option"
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

    <RadioRegions class="inline" v-bind="regions" @select="selectCountry" @retry="emit('expand')" />
    <PickerPopover
      v-if="trigger"
      :open="open"
      :anchor="trigger"
      :id="panelId"
      :label="t('radio.scope.country')"
      focus-panel
      @close="close"
    >
      <RadioRegions v-bind="regions" @select="selectCountry" @retry="emit('expand')" />
    </PickerPopover>
  </nav>
</template>

<style scoped>
.radio-scope-option span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-scope-caret {
  transition: transform 140ms ease;
}

.radio-scope-option.is-open .radio-scope-caret {
  transform: rotate(180deg);
}

.radio-scope-option:focus-visible {
  background: var(--meowv-os-hover);
}
@container media-app (width > 720px) {
  .media-nav.radio-scope {
    height: 100%;
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
  }
  .radio-scope .radio-scope-option[aria-haspopup] {
    display: none;
  }
  .inline {
    margin-top: 14px;
  }
}
@container media-app (max-width:720px) {
  .inline {
    display: none;
  }
  .radio-scope-option {
    max-width: 180px;
  }
}
</style>

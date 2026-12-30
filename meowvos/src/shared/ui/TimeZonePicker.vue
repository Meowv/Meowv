<script setup lang="ts">
import PickerPopover from './PickerPopover.vue';
import { UiIcon } from '@/shared/icons';
import { computed, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import { searchCities } from '@/shared/time/timeZoneCities';
import { supportedTimeZone, timeZoneLabel, timeZones } from '@/shared/time/timeZones';

/**
 * 时区选择器。
 *
 * 触发器、搜索框与下拉行参照参考实现 `TimezoneDropdown`：玻璃输入框展开为可滚动面板，
 * 而不是原生 `<select>`——几百个时区必须能搜。
 *
 * 设置页与时钟小组件共用：`compact` 收窄触发器以放进设置行，
 * `localLabel` 决定空值那一项的叫法（「跟随系统」或「本地时间」）。
 */

const props = defineProps<{
  modelValue: string;
  fieldId: string;
  t: Translate;
  /** 空值选项的文案，默认「本地时间」。 */
  localLabel?: string;
  /** 仅缩短空值时的按钮文字，保留完整的选项和读屏名称。 */
  localSummary?: string;
  compact?: boolean;
  /** 在内容自适应的配置窗中直接展示搜索和选项，让列表参与窗口测量。 */
  inline?: boolean;
}>();

const emit = defineEmits<{ 'update:modelValue': [zone: string] }>();
const query = ref('');
const open = ref(false);

const list = ref<HTMLElement>();
watch(query, () => {
  if (list.value) list.value.scrollTop = 0;
});

const localText = computed(() => props.localLabel ?? props.t('common.timeZone.local'));

const options = computed(() => {
  const selected = supportedTimeZone(props.modelValue);
  const choices = selected && !timeZones.includes(selected) ? [selected, ...timeZones] : timeZones;
  const search = query.value.trim().replaceAll('_', ' ').toLocaleLowerCase();
  const matches = search ? new Set(searchCities(search).map((city) => city.timezone)) : undefined;
  const local = { value: '', label: localText.value };
  return [
    local,
    ...choices.map((zone) => ({
      value: zone,
      label: timeZoneLabel(zone, props.t),
    })),
  ].filter(
    ({ label, value }) =>
      matches?.has(value) ||
      (label + ' ' + value).replaceAll('_', ' ').toLocaleLowerCase().includes(search),
  );
});

const selectedLabel = computed(() => {
  if (!props.modelValue) return localText.value;
  return timeZoneLabel(props.modelValue, props.t);
});

function choose(value: string): void {
  emit('update:modelValue', value);
  if (!props.inline) close(true);
}

const anchor = ref<HTMLButtonElement>();
function close(restore: boolean) {
  open.value = false;
  query.value = '';
  if (restore) anchor.value?.focus();
}
function navigate(event: KeyboardEvent) {
  if (event.isComposing || !(event.target instanceof HTMLButtonElement)) return;
  const button = event.target;
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const target =
    event.key === 'ArrowDown'
      ? button.nextElementSibling
      : event.key === 'ArrowUp'
        ? button.previousElementSibling
        : event.key === 'Home'
          ? list.value?.firstElementChild
          : list.value?.lastElementChild;
  if (target instanceof HTMLElement) target.focus();
  else if (event.key === 'ArrowUp')
    (list.value?.previousElementSibling as HTMLElement | null)?.focus();
}
function clearSearch(event: KeyboardEvent) {
  if (!query.value || event.isComposing) return;
  event.preventDefault();
  event.stopPropagation();
  query.value = '';
}
</script>

<template>
  <div class="relative">
    <div v-if="inline" class="mb-3 flex items-center justify-between gap-3">
      <label :for="fieldId" class="meowv-os-section-label">{{
        t('settings.general.timeZone')
      }}</label>
      <span
        class="truncate text-(length:--text-control-size) text-[var(--text-secondary)]"
        aria-live="polite"
        >{{ selectedLabel }}</span
      >
    </div>
    <button
      v-else
      :id="fieldId"
      type="button"
      class="meowv-os-select-trigger flex w-full items-center justify-between text-left"
      :class="
        compact
          ? 'px-2.5 py-1.5 text-(length:--text-control-size)'
          : 'px-4 py-3.5 text-(length:--text-body-size)'
      "
      :aria-expanded="open"
      :aria-label="selectedLabel"
      :title="selectedLabel"
      ref="anchor"
      aria-haspopup="dialog"
      :aria-controls="open ? fieldId + '-panel' : undefined"
      @click="open ? close(true) : (open = true)"
    >
      <span class="min-w-0 truncate">{{
        !modelValue && localSummary ? localSummary : selectedLabel
      }}</span>
      <UiIcon
        name="chevron-down"
        :size="14"
        class="ml-2 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] transition-transform"
        :class="open ? 'rotate-180' : ''"
      />
    </button>

    <component
      :is="inline ? 'div' : PickerPopover"
      v-if="inline || (open && anchor)"
      v-bind="
        inline
          ? {}
          : {
              anchor,
              open,
              id: fieldId + '-panel',
              label: t('common.timeZone.search'),
              focusPanel: true,
              escapeClears: !!query,
            }
      "
      @close="close"
    >
      <div class="zone-inline" @keydown.escape="clearSearch">
        <input
          v-model="query"
          :id="inline ? fieldId : undefined"
          type="search"
          class="mb-2 w-full rounded-lg border border-transparent bg-[var(--meowv-os-tile)] px-3 py-2 text-(length:--text-control-size) text-[var(--text)] outline-none placeholder:text-[var(--text-subtle)] focus:bg-[var(--meowv-os-focus)]"
          :aria-label="t('common.timeZone.search')"
          :placeholder="t('common.timeZone.search')"
          data-picker-focus
          @keydown.down.prevent="list?.querySelector('button')?.focus()"
        />
        <div
          ref="list"
          @keydown="navigate"
          role="listbox"
          :aria-label="t('common.timeZone.search')"
          class="meowv-os-scrollbar overflow-y-auto overscroll-contain"
          :class="inline ? 'zone-options' : 'zone-options max-h-[240px]'"
        >
          <button
            v-for="option in options"
            :key="option.value"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-(length:--text-control-size) transition-colors"
            :class="
              modelValue === option.value
                ? 'bg-[var(--meowv-os-selected)] text-[var(--text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--meowv-os-tile)] hover:text-[var(--text)]'
            "
            role="option"
            :aria-selected="modelValue === option.value"
            @click="choose(option.value)"
          >
            <span class="min-w-0" :class="option.value ? 'truncate' : 'wrap-anywhere'">{{
              option.label
            }}</span>
            <span
              v-if="option.value"
              class="zone-code shrink-0 text-(length:--text-micro-size) text-[var(--text-subtle)]"
              >{{ option.value }}</span
            >
            <UiIcon
              v-if="modelValue === option.value"
              name="confirm"
              :size="12"
              :stroke="2"
              class="shrink-0 text-[var(--meowv-os-accent)]"
            />
          </button>
          <p
            v-if="!options.length"
            role="status"
            class="px-4 py-3 text-(length:--text-control-size) text-[var(--text-muted)]"
          >
            {{ t('common.timeZone.empty') }}
          </p>
        </div>
      </div>
    </component>
  </div>
</template>

<style scoped>
label.meowv-os-section-label {
  margin-bottom: 0;
}
.zone-inline {
  container-type: inline-size;
}
.zone-options {
  height: clamp(96px, calc(100dvh - 316px), 320px);
}
@container (max-width: 420px) {
  .zone-options [role='option'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 8px;
    padding: 8px 12px;
  }
  .zone-options .zone-code {
    grid-column: 1;
    grid-row: 2;
    overflow-wrap: anywhere;
  }
  .zone-options :deep(svg) {
    grid-column: 2;
    grid-row: 1;
  }
}
</style>

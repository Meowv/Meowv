<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { supportedTimeZone, timeZoneLabel, timeZones } from '../utils/timezones'

/**
 * Timezone selector.
 *
 * Trigger, search box and dropdown rows mirror the reference `TimezoneDropdown`: a full-width
 * glass field that expands into a scrollable panel, not a native `<select>`.
 */

const props = defineProps<{
  modelValue: string
  fieldId: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ 'update:modelValue': [zone: string] }>()
const settings = useSettingsStore()
const query = ref('')
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const options = computed(() => {
  const selected = supportedTimeZone(props.modelValue)
  const choices = selected && !timeZones.includes(selected) ? [selected, ...timeZones] : timeZones
  const search = query.value.trim().replaceAll('_', ' ').toLocaleLowerCase()
  const local = { value: '', label: props.t('widget.clock.tzLocal') }
  return [local, ...choices.map((zone) => ({
    value: zone,
    label: timeZoneLabel(zone, settings.language === 'zh'),
  }))].filter(({ label, value }) => (label + ' ' + value).replaceAll('_', ' ').toLocaleLowerCase().includes(search))
})

const selectedLabel = computed(() => {
  if (!props.modelValue) return props.t('widget.clock.tzLocal')
  return timeZoneLabel(props.modelValue, settings.language === 'zh')
})

function choose(value: string): void {
  emit('update:modelValue', value)
  open.value = false
  query.value = ''
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) open.value = false
}

function onEscape(event: KeyboardEvent): void {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  if (query.value) query.value = ''
  else open.value = false
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))
</script>

<template>
  <div ref="root" class="relative">
    <button
      :id="fieldId"
      type="button"
      class="flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/40 px-4 py-3.5 text-left text-[14px] text-white transition-all hover:border-white/30 focus:border-[#72d565]/50 focus:outline-none"
      :aria-expanded="open"
      aria-haspopup="listbox"
      @click="open = !open"
    >
      <span class="min-w-0 truncate">{{ selectedLabel }}</span>
      <svg class="ml-2 h-3.5 w-3.5 shrink-0 text-white/40 transition-transform" :class="open ? 'rotate-180' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <div
      v-if="open"
      class="absolute left-0 top-full z-30 mt-2 w-full rounded-2xl border border-white/10 bg-[#1a1c1a]/95 p-2 shadow-2xl backdrop-blur-2xl"
      role="listbox"
    >
      <input
        v-model="query"
        type="text"
        class="mb-2 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-white outline-none placeholder:text-white/30 focus:border-[#72d565]/50"
        :aria-label="t('widget.clock.searchZone')"
        :placeholder="t('widget.clock.searchZone')"
        @keydown.escape="onEscape"
      />
      <div class="no-scrollbar max-h-[240px] overflow-y-auto">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-[13px] transition-colors"
          :class="modelValue === option.value ? 'bg-white/5 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'"
          role="option"
          :aria-selected="modelValue === option.value"
          @click="choose(option.value)"
        >
          <span class="min-w-0 truncate">{{ option.label }}</span>
          <span v-if="option.value" class="shrink-0 text-[11px] text-white/30">{{ option.value }}</span>
        </button>
        <p v-if="!options.length" role="status" class="px-4 py-3 text-[13px] text-white/45">{{ t('widget.clock.noZone') }}</p>
      </div>
    </div>
  </div>
</template>

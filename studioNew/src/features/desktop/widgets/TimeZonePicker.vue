<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { supportedTimeZone, timeZoneLabel, timeZones } from '../utils/timezones'

const props = defineProps<{
  modelValue: string
  fieldId: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ 'update:modelValue': [zone: string] }>()
const settings = useSettingsStore()
const query = ref('')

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
function onEscape(event: KeyboardEvent): void {
  if (!query.value || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  query.value = ''
}
</script>

<template>
  <div class="mb-3 space-y-2">
    <input
      v-model="query"
      type="search"
      class="w-full rounded-lg border border-white/15 bg-black/35 px-3 py-2 text-sm text-white"
      :aria-label="t('widget.clock.searchZone')"
      :placeholder="t('widget.clock.searchZone')"
      @keydown.escape="onEscape"
    />
    <select
      v-if="options.length"
      :id="fieldId"
      :value="modelValue"
      size="5"
      class="w-full rounded-lg border border-white/15 bg-[#1a1a2e] p-1 text-sm text-white"
      @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="{ value, label } in options" :key="value" :value="value" class="rounded px-2 py-1">
        {{ label }}{{ value && value !== 'UTC' ? ` · ${value}` : '' }}
      </option>
    </select>
    <p v-else role="status" class="p-2 text-xs text-white/65">{{ t('widget.clock.noZone') }}</p>
  </div>
</template>

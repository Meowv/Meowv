<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { supportedTimeZone, timeZoneLabel, timeZones } from './timezones'

/**
 * 时区选择器。
 *
 * 触发器、搜索框与下拉行参照参考实现 `TimezoneDropdown`：全宽玻璃输入框展开为可滚动面板，
 * 而不是原生 `<select>`。
 */

const props = defineProps<{
  modelValue: string
  fieldId: string
  language: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ 'update:modelValue': [zone: string] }>()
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
    label: timeZoneLabel(zone, props.language === 'zh'),
  }))].filter(({ label, value }) => (label + ' ' + value).replaceAll('_', ' ').toLocaleLowerCase().includes(search))
})

const selectedLabel = computed(() => {
  if (!props.modelValue) return props.t('widget.clock.tzLocal')
  return timeZoneLabel(props.modelValue, props.language === 'zh')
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
      class="flex w-full items-center justify-between rounded-xl border border-transparent bg-[var(--studio-selected)] px-4 py-3.5 text-left text-[14px] text-[var(--text)] transition-all focus:outline-none"
      :aria-expanded="open"
      aria-haspopup="listbox"
      @click="open = !open"
    >
      <span class="min-w-0 truncate">{{ selectedLabel }}</span>
      <UiIcon name="chevron-down" :size="14" class="ml-2 h-3.5 w-3.5 shrink-0 text-[var(--studio-accent)] transition-transform" :class="open ? 'rotate-180' : ''" />
    </button>

    <div
      v-if="open"
      class="context-menu-glass absolute left-0 top-full z-30 mt-2 w-full rounded-2xl border p-2"
      role="listbox"
    >
      <input
        v-model="query"
        type="text"
        class="mb-2 w-full rounded-lg border border-transparent bg-[var(--studio-tile)] px-3 py-2 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--text-subtle)] focus:bg-[var(--studio-focus)]"
        :aria-label="t('widget.clock.searchZone')"
        :placeholder="t('widget.clock.searchZone')"
        @keydown.escape="onEscape"
      />
      <div class="studio-scrollbar max-h-[240px] overflow-y-auto">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-[13px] transition-colors"
          :class="modelValue === option.value ? 'text-[var(--text)]' : 'text-[var(--text-secondary)] hover:bg-[var(--studio-tile)] hover:text-[var(--text)]'"
          role="option"
          :aria-selected="modelValue === option.value"
          @click="choose(option.value)"
        >
          <span class="min-w-0 truncate">{{ option.label }}</span>
          <span v-if="option.value" class="shrink-0 text-[11px] text-[var(--text-subtle)]">{{ option.value }}</span>
          <UiIcon v-if="modelValue === option.value" name="confirm" :size="12" :stroke="2" class="shrink-0 text-[var(--studio-accent)]" />
        </button>
        <p v-if="!options.length" role="status" class="px-4 py-3 text-[13px] text-[var(--text-muted)]">{{ t('widget.clock.noZone') }}</p>
      </div>
    </div>
  </div>
</template>

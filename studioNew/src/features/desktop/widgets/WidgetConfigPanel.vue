<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import type { DesktopItem, WidgetConfig, WidgetSize, WidgetType } from '@/types/desktop'
import { DESKTOP_LIMITS } from '@/types/desktop'
import { dateTimeInputIso, dateTimeInputValue } from '../utils/dateTime'
import TimeZonePicker from './TimeZonePicker.vue'
import { createDefaultConfig, getWidgetDefinition, type ConfigField } from '../registry/widgetRegistry'

/**
 * Widget configuration editor.
 *
 * Config fields are supplied by the widget registry and saved through the desktop store.
 */

const props = defineProps<{
  item: DesktopItem
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'save', itemId: string, config: WidgetConfig, size: WidgetSize): void
  (event: 'cancel'): void
  (event: 'delete', itemId: string): void
}>()

const type = computed<WidgetType>(() => props.item.widgetType ?? 'clock')
const definition = computed(() => getWidgetDefinition(type.value))
const fields = computed<readonly ConfigField[]>(() => definition.value?.configFields ?? [])
const selectedSize = ref<WidgetSize>(props.item.widgetSize ?? definition.value?.defaultSize ?? 'medium')

const draft = ref<Record<string, unknown>>({ ...createDefaultConfig(type.value), ...(props.item.widgetConfig ?? {}) })

const dateError = ref(false)

const firstInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

onMounted(() => {
  void nextTick(() => firstInput.value?.focus())
})

/** Pairs are edited as `FROM-TO` tokens. Invalid tokens are dropped rather than saved as junk. */
const pairsText = ref(
  ((draft.value.pairs as Array<{ from: string; to: string }> | undefined) ?? [])
    .map((pair) => `${pair.from}-${pair.to}`)
    .join(', '),
)

const watchlistText = ref(
  ((draft.value.watchlist as Array<{ symbol: string; name: string; market: string }> | undefined) ?? [])
    .map((entry) => `${entry.symbol},${entry.name},${entry.market}`)
    .join('\n'),
)

function updateDate(key: string, event: Event): void {
  const value = (event.target as HTMLInputElement).value
  const iso = dateTimeInputIso(value)
  dateError.value = iso === null
  update(key, iso ?? '')
}

function update(key: string, value: unknown): void {
  draft.value = { ...draft.value, [key]: value }
}

function parsePairs(input: string): Array<{ from: string; to: string }> {
  return input
    .split(/[,;\s]+/)
    .map((token) => token.trim().toUpperCase())
    .map((token) => token.split('-'))
    .filter((parts) => parts.length === 2 && parts[0]!.length >= 2 && parts[1]!.length >= 2)
    .map((parts) => ({ from: parts[0]!, to: parts[1]! }))
}

function parseWatchlist(input: string): Array<{ symbol: string; name: string; market: 'US' | 'HK' | 'CN' }> {
  return input
    .split('\n')
    .map((line) => line.split(',').map((cell) => cell.trim()))
    .filter((cells) => cells[0] !== undefined && cells[0] !== '')
    .map((cells) => ({
      symbol: cells[0]!.toUpperCase(),
      name: cells[1] || cells[0]!.toUpperCase(),
      market: cells[2] === 'HK' || cells[2] === 'CN' ? cells[2] : ('US' as const),
    }))
}

function save(): void {
  if (type.value === 'countdown' && !dateTimeInputValue(String(draft.value.targetDate ?? ''))) {
    dateError.value = true
    return
  }
  const config = { ...draft.value, widgetType: type.value } as unknown as WidgetConfig

  if (fields.value.some((field) => field.kind === 'currency-pairs')) {
    ;(config as unknown as { pairs: unknown }).pairs = parsePairs(pairsText.value)
  }
  if (fields.value.some((field) => field.kind === 'stock-list')) {
    ;(config as unknown as { watchlist: unknown }).watchlist = parseWatchlist(watchlistText.value)
  }
  if (type.value === 'stickyNote') {
    const content = String((config as unknown as { content?: string }).content ?? '')
    ;(config as unknown as { content: string }).content = Array.from(content).slice(0, DESKTOP_LIMITS.maxStickyNoteCodePoints).join('')
  }

  emit('save', props.item.id, config, selectedSize.value)
}
</script>

<template>
  <div
    class="h-full w-full overflow-y-auto p-5 text-white window-content"
    style="color-scheme: dark"
    data-widget-config
  >
    <h2 class="mb-4 flex items-center gap-2 text-[15px] font-semibold text-white">
      <span>{{ definition?.icon }}</span>
      <span>{{ definition ? t(definition.labelKey) : type }}</span>
    </h2>

    <fieldset v-if="definition && definition.sizes.length > 1" class="mb-4">
      <legend class="mb-2 text-[12px] text-white/60">{{ t('widget.gallery.size') }}</legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="size in definition.sizes"
          :key="size"
          type="button"
          :aria-pressed="selectedSize === size"
          :data-widget-size="size"
          class="rounded-lg border border-white/15 px-3 py-1.5 text-xs aria-pressed:bg-white/20"
          @click="selectedSize = size"
        >{{ t('widget.size.' + size) }}</button>
      </div>
    </fieldset>

    <template v-for="(field, index) in fields" :key="field.key">
      <label class="mb-1 block text-[12px] text-white/50" :for="`field-${field.key}`">{{ t(field.labelKey) }}</label>

      <!-- text (textarea for long content such as a sticky note) -->
      <template v-if="field.kind === 'text'">
        <textarea
          v-if="(field.maxLength ?? 0) >= 500"
          :id="`field-${field.key}`"
          :ref="(element) => { if (index === 0) firstInput = element as HTMLTextAreaElement }"
          class="mb-3 h-32 w-full resize-none rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[14px] text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
          :maxlength="field.maxLength"
          :value="String(draft[field.key] ?? '')"
          :placeholder="t('widget.stickyNote.empty')"
          @input="update(field.key, ($event.target as HTMLTextAreaElement).value)"
        />
        <input
          v-else
          :id="`field-${field.key}`"
          :ref="(element) => { if (index === 0) firstInput = element as HTMLInputElement }"
          type="text"
          class="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[14px] text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
          :value="String(draft[field.key] ?? '')"
          :placeholder="field.placeholderKey ? t(field.placeholderKey) : ''"
          @input="update(field.key, ($event.target as HTMLInputElement).value)"
        />
      </template>

      <!-- datetime -->
      <input
        v-else-if="field.kind === 'datetime'"
        :id="`field-${field.key}`"
        type="datetime-local"
        class="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[14px] text-white focus:border-white/50 focus:outline-none"
        :value="dateTimeInputValue(String(draft[field.key] ?? ''))"
        @input="updateDate(field.key, $event)"
      />

      <TimeZonePicker
        v-else-if="field.kind === 'timezone'"
        :field-id="`field-${field.key}`"
        :model-value="String(draft[field.key] ?? '')"
        :t="t"
        @update:model-value="update(field.key, $event)"
      />

      <!-- select -->
      <select
        v-else-if="field.kind === 'select'"
        :id="`field-${field.key}`"
        class="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[14px] text-white focus:border-white/50 focus:outline-none"
        :value="String(draft[field.key] ?? '')"
        @change="update(field.key, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in field.options" :key="option.value" :value="option.value" class="bg-[#1a1a2e]">
          {{ t(option.labelKey) }}
        </option>
      </select>

      <!-- colour -->
      <div v-else-if="field.kind === 'color'" class="mb-3 flex gap-2">
        <button
          v-for="color in field.options"
          :key="color"
          type="button"
          class="h-7 w-7 rounded-full border-2 transition-transform hover:scale-110"
          :class="draft[field.key] === color ? 'border-white' : 'border-white/20'"
          :style="{
            backgroundColor:
              color === 'yellow' ? '#e6c85a'
              : color === 'pink' ? '#d678a0'
              : color === 'green' ? '#5abe8c'
              : color === 'blue' ? '#5a96dc'
              : color === 'purple' ? '#9678dc'
              : '#e69650',
          }"
          :aria-label="color"
          @click="update(field.key, color)"
        />
      </div>

      <!-- currency pairs -->
      <input
        v-else-if="field.kind === 'currency-pairs'"
        :id="`field-${field.key}`"
        v-model="pairsText"
        type="text"
        class="mb-3 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[14px] text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
        placeholder="USD-CNY, EUR-CNY"
      />

      <!-- stock watchlist -->
      <textarea
        v-else-if="field.kind === 'stock-list'"
        :id="`field-${field.key}`"
        v-model="watchlistText"
        class="mb-3 h-24 w-full resize-none rounded-xl border border-white/10 bg-black/40 px-4 py-3 font-mono text-[13px] text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
        placeholder="AAPL,Apple,US"
      />
    </template>

    <p v-if="dateError" role="alert" class="mb-3 text-[12px] text-red-300">{{ t('widget.config.invalidDate') }}</p>

    <p v-if="fields.length === 0 && definition?.sizes.length === 1" class="mb-4 text-[12px] text-white/40">{{ t('widget.config.none') }}</p>

    <div class="mt-2 flex gap-2">
      <button
        type="button"
        class="flex-1 rounded-xl border border-white/20 bg-white/10 py-3 text-[13px] font-bold text-white shadow-lg transition-colors hover:bg-white/20"
        @click="save"
      >
        {{ t('desktop.save') }}
      </button>
      <button
        type="button"
        class="rounded-xl border border-white/10 px-4 py-3 text-[13px] text-white/60 transition-colors hover:bg-white/[0.08]"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </button>
    </div>

    <button
      type="button"
      class="mt-3 w-full rounded-xl px-4 py-2 text-[12px] text-red-400 transition-colors hover:bg-red-500/[0.12]"
      @click="emit('delete', item.id)"
    >
      {{ t('desktop.deleteItem') }}
    </button>
  </div>
</template>

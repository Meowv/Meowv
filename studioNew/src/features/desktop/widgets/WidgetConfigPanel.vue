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

function updateDate(key: string, event: Event): void {
  const value = (event.target as HTMLInputElement).value
  const iso = dateTimeInputIso(value)
  dateError.value = iso === null
  update(key, iso ?? '')
}

function update(key: string, value: unknown): void {
  draft.value = { ...draft.value, [key]: value }
}

function save(): void {
  if (type.value === 'countdown' && !dateTimeInputValue(String(draft.value.targetDate ?? ''))) {
    dateError.value = true
    return
  }
  const config = { ...draft.value, widgetType: type.value } as unknown as WidgetConfig

  if (type.value === 'stickyNote') {
    const content = String((config as unknown as { content?: string }).content ?? '')
    ;(config as unknown as { content: string }).content = Array.from(content).slice(0, DESKTOP_LIMITS.maxStickyNoteCodePoints).join('')
  }

  emit('save', props.item.id, config, selectedSize.value)
}
</script>

<template>
  <div
    class="h-full w-full overflow-y-auto p-6 text-white window-content sm:p-8"
    style="color-scheme: dark"
    data-widget-config
  >
    <div class="mb-5 flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 p-3">
      <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-[22px]">{{ definition?.icon }}</span>
      <div class="min-w-0">
        <h2 class="truncate text-[15px] font-semibold text-white">{{ definition ? t(definition.labelKey) : type }}</h2>
        <p class="mt-0.5 text-[11px] text-white/40">{{ t('widget.config.title') }}</p>
      </div>
    </div>

    <fieldset v-if="definition && definition.sizes.length > 1" class="mb-4">
      <legend class="studio-section-label">{{ t('widget.gallery.size') }}</legend>
      <div class="overflow-hidden rounded-xl border border-white/10 bg-black/40">
        <button
          v-for="(size, index) in definition.sizes"
          :key="size"
          type="button"
          :aria-pressed="selectedSize === size"
          :data-widget-size="size"
          class="flex w-full items-center justify-between px-5 py-3.5 text-[13px] font-medium transition-colors"
          :class="[
            index < definition.sizes.length - 1 ? 'border-b border-white/5' : '',
            selectedSize === size ? 'bg-white/5 text-white/90' : 'text-white/50 hover:bg-white/5 hover:text-white/90',
          ]"
          @click="selectedSize = size"
        >
          <span>{{ t('widget.size.' + size) }}</span>
          <span v-if="selectedSize === size" class="text-[#72d565]">✓</span>
        </button>
      </div>
    </fieldset>

    <template v-for="(field, index) in fields" :key="field.key">
      <label class="studio-section-label" :for="`field-${field.key}`">{{ t(field.labelKey) }}</label>

      <!-- text (textarea for long content such as a sticky note) -->
      <template v-if="field.kind === 'text'">
        <textarea
          v-if="(field.maxLength ?? 0) >= 500"
          :id="`field-${field.key}`"
          :ref="(element) => { if (index === 0) firstInput = element as HTMLTextAreaElement }"
          class="studio-input mb-3 h-32 resize-none"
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
          class="studio-input mb-3"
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
        class="studio-input mb-3"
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
        class="studio-input mb-3"
        :value="String(draft[field.key] ?? '')"
        @change="update(field.key, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in field.options" :key="option.value" :value="option.value" class="bg-[#1a1a2e]">
          {{ t(option.labelKey) }}
        </option>
      </select>

      <!-- colour -->
      <div v-else-if="field.kind === 'color'" class="mb-3 flex gap-3">
        <button
          v-for="color in field.options"
          :key="color"
          type="button"
          class="h-8 w-8 rounded-full transition-transform hover:scale-110"
          :class="draft[field.key] === color ? 'ring-2 ring-white ring-offset-2 ring-offset-black/40' : ''"
          :style="{
            backgroundColor:
              color === 'yellow' ? '#F9E547'
              : color === 'pink' ? '#F48FB1'
              : color === 'green' ? '#81C784'
              : color === 'blue' ? '#64B5F6'
              : color === 'purple' ? '#BA68C8'
              : '#FFB74D',
          }"
          :aria-label="color"
          @click="update(field.key, color)"
        />
      </div>

    </template>

    <p v-if="dateError" role="alert" class="mb-3 text-[12px] text-red-300">{{ t('widget.config.invalidDate') }}</p>

    <p v-if="fields.length === 0 && definition?.sizes.length === 1" class="mb-4 text-[12px] text-white/40">{{ t('widget.config.none') }}</p>

    <div class="mt-6 flex gap-3">
      <button
        type="button"
        class="studio-primary-button flex-1"
        @click="save"
      >
        {{ t('desktop.save') }}
      </button>
      <button
        type="button"
        class="studio-secondary-button min-w-24"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </button>
    </div>

    <button
      type="button"
      class="studio-danger-button mt-3 w-full"
      @click="emit('delete', item.id)"
    >
      {{ t('desktop.deleteItem') }}
    </button>
  </div>
</template>

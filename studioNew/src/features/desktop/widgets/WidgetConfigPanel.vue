<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'
import type { DesktopItem, WidgetConfig, WidgetSize, WidgetType } from '@/types/desktop'
import { DESKTOP_LIMITS } from '@/types/desktop'
import { dateTimeInputIso, dateTimeInputValue } from '../utils/dateTime'
import TimeZonePicker from './TimeZonePicker.vue'
import { createDefaultConfig, getWidgetDefinition, widgetSizeLabel, type ConfigField } from '../registry/widgetRegistry'

/**
 * 组件配置编辑器。
 *
 * 配置字段由组件注册表提供，通过桌面 store 保存。
 */

const props = defineProps<{
  item: DesktopItem
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'save', itemId: string, config: WidgetConfig, size: WidgetSize): void
}>()

const type = computed<WidgetType>(() => props.item.widgetType ?? 'clock')
const definition = computed(() => getWidgetDefinition(type.value))
const fields = computed<readonly ConfigField[]>(() => definition.value?.configFields ?? [])
const selectedSize = ref<WidgetSize>(props.item.widgetSize ?? definition.value?.defaultSize ?? 'medium')

const draft = ref<Record<string, unknown>>({ ...createDefaultConfig(type.value), ...(props.item.widgetConfig ?? {}) })

const dateError = ref(false)
const dateToastKey = `widget-config-date:${props.item.id}`

const firstInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

onMounted(() => {
  void nextTick(() => firstInput.value?.focus())
})
onBeforeUnmount(() => dismissToastKey(dateToastKey))

function updateDate(key: string, event: Event): void {
  const value = (event.target as HTMLInputElement).value
  const iso = dateTimeInputIso(value)
  dateError.value = iso === null
  dismissToastKey(dateToastKey)
  update(key, iso ?? '')
}

function update(key: string, value: unknown): void {
  draft.value = { ...draft.value, [key]: value }
}

function save(): void {
  if (type.value === 'countdown' && !dateTimeInputValue(String(draft.value.targetDate ?? ''))) {
    dateError.value = true
    showToast(props.t('widget.config.invalidDate'), { kind: 'warning', key: dateToastKey })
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
    class="no-scrollbar h-full w-full overflow-y-auto p-6 text-white sm:p-8"
    style="color-scheme: dark"
    data-widget-config
  >
    <div class="space-y-5">
      <fieldset v-if="definition && definition.sizes.length > 1">
        <legend class="studio-section-label ml-1">{{ t('widget.gallery.size') }}</legend>
        <div class="overflow-hidden rounded-xl border border-white/10 bg-black/40">
          <button
            v-for="(size, index) in definition.sizes"
            :key="size"
            type="button"
            :aria-pressed="selectedSize === size"
            :data-widget-size="size"
            class="flex w-full items-center justify-between px-5 py-4 text-[14px] font-medium transition-colors"
            :class="[
              index < definition.sizes.length - 1 ? 'border-b border-white/5' : '',
              selectedSize === size ? 'bg-white/5 text-white/90' : 'text-white/50 hover:bg-white/5 hover:text-white/90',
            ]"
            @click="selectedSize = size"
          >
            <span>{{ widgetSizeLabel(size, t) }}</span>
            <span v-if="selectedSize === size" class="text-[#72d565]">✓</span>
          </button>
        </div>
      </fieldset>

      <template v-for="field in fields" :key="field.key">
        <div>
          <label class="studio-section-label ml-1" :for="`field-${field.key}`">{{ t(field.labelKey) }}</label>

          <!-- text：长内容使用 textarea，如便签 -->
          <textarea
            v-if="field.kind === 'text' && (field.maxLength ?? 0) >= 500"
            :id="`field-${field.key}`"
            :ref="(element) => { if (field === fields[0]) firstInput = element as HTMLTextAreaElement }"
            class="studio-input !py-3.5 h-32 resize-none"
            :maxlength="field.maxLength"
            :value="String(draft[field.key] ?? '')"
            :placeholder="t('widget.stickyNote.empty')"
            @input="update(field.key, ($event.target as HTMLTextAreaElement).value)"
          />
          <input
            v-else-if="field.kind === 'text'"
            :id="`field-${field.key}`"
            :ref="(element) => { if (field === fields[0]) firstInput = element as HTMLInputElement }"
            type="text"
            class="studio-input !py-3.5"
            :value="String(draft[field.key] ?? '')"
            :placeholder="field.placeholderKey ? t(field.placeholderKey) : ''"
            @input="update(field.key, ($event.target as HTMLInputElement).value)"
          />

          <!-- 日期时间 -->
          <input
            v-else-if="field.kind === 'datetime'"
            :id="`field-${field.key}`"
            type="datetime-local"
            :aria-invalid="dateError"
            class="studio-input !py-3.5"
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

          <!-- select：参考实现使用全宽分段行，而非原生 select -->
          <div v-else-if="field.kind === 'select'" class="overflow-hidden rounded-xl border border-white/10 bg-black/40">
            <button
              v-for="(option, index) in field.options"
              :key="option.value"
              type="button"
              class="flex w-full items-center justify-between px-5 py-4 text-[14px] font-medium transition-colors"
              :class="[
                index < field.options.length - 1 ? 'border-b border-white/5' : '',
                draft[field.key] === option.value ? 'bg-white/5 text-white/90' : 'text-white/50 hover:bg-white/5 hover:text-white/90',
              ]"
              :aria-pressed="draft[field.key] === option.value"
              @click="update(field.key, option.value)"
            >
              <span>{{ t(option.labelKey) }}</span>
              <span v-if="draft[field.key] === option.value" class="text-[#72d565]">✓</span>
            </button>
          </div>

          <!-- 颜色 -->
          <div v-else-if="field.kind === 'color'" class="flex gap-3">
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
              :aria-label="t(`widget.stickyNote.color.${color}`)"
              @click="update(field.key, color)"
            />
          </div>
        </div>
      </template>

      <div v-if="fields.length === 0 && definition?.sizes.length === 1" class="rounded-xl border border-white/[0.06] bg-black/20 p-4">
        <p class="text-[13px] leading-relaxed text-white/50">{{ t('widget.config.none') }}</p>
      </div>

      <button
        type="button"
        class="studio-primary-button w-full !py-3.5 !text-[14px]"
        @click="save"
      >
        {{ t('desktop.save') }}
      </button>
    </div>
  </div>
</template>

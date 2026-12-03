<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { dateTimeInputIso, dateTimeInputValue } from './dateTime';
import { getWidgetDefinition, normalizeWidgetConfig, widgetSizeLabel } from '../registry';
import { StudioIcon } from '@/shared/icons';

const props = defineProps<{ item: DesktopItem; language: string; t: Translate }>();
const emit = defineEmits<{ save: [itemId: string, config: WidgetConfig, size: WidgetSize] }>();

const definition = computed(() => getWidgetDefinition(props.item.widgetType ?? 'clock'));
const fields = computed(() => definition.value?.config.fields ?? []);
const customEditor = computed(() => {
  const load = definition.value?.configEditor;
  return load ? defineAsyncComponent(load) : undefined;
});
const selectedSize = ref<WidgetSize>(
  props.item.widgetSize ?? definition.value?.layout.defaultSize ?? 'medium',
);
const draft = ref<Record<string, unknown>>({
  ...definition.value?.config.default(),
  ...props.item.widgetConfig,
});
const invalidField = ref<string>();
const toastKey = `widget-config-date:${props.item.id}`;
const firstInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);

onMounted(() => void nextTick(() => firstInput.value?.focus()));
onBeforeUnmount(() => dismissToastKey(toastKey));

function updateDate(key: string, event: Event): void {
  const iso = dateTimeInputIso((event.target as HTMLInputElement).value);
  invalidField.value = iso === null ? key : undefined;
  dismissToastKey(toastKey);
  update(key, iso ?? '');
}

function update(key: string, value: unknown): void {
  draft.value = { ...draft.value, [key]: value };
}

function save(): void {
  const entry = definition.value;
  if (!entry) return;
  const error = entry.config.validate?.(draft.value);
  if (error) {
    invalidField.value = error.field;
    showToast(props.t(error.messageKey), { kind: 'warning', key: toastKey });
    return;
  }
  const config = normalizeWidgetConfig({ ...draft.value, widgetType: entry.type } as WidgetConfig);
  emit('save', props.item.id, config, selectedSize.value);
}
</script>

<template>
  <div
    class="no-scrollbar h-full w-full overflow-y-auto p-6 text-white sm:p-8"
    style="color-scheme: dark"
    data-widget-config
  >
    <div class="space-y-5">
      <fieldset v-if="definition && definition.layout.sizes.length > 1">
        <legend class="studio-section-label ml-1">{{ t('widget.gallery.size') }}</legend>
        <div class="overflow-hidden rounded-xl border border-transparent bg-black/40">
          <button
            v-for="(size, index) in definition.layout.sizes"
            :key="size"
            type="button"
            :aria-pressed="selectedSize === size"
            :data-widget-size="size"
            class="flex w-full items-center justify-between px-5 py-4 text-[14px] font-medium transition-colors"
            :class="[
              index < definition.layout.sizes.length - 1 ? 'border-b border-transparent' : '',
              selectedSize === size
                ? 'bg-white/5 text-white/90'
                : 'text-white/50 hover:bg-white/5 hover:text-white/90',
            ]"
            @click="selectedSize = size"
          >
            <span>{{ widgetSizeLabel(size) }}</span>
            <StudioIcon
              v-if="selectedSize === size"
              name="check"
              variant="line"
              :size="14"
              :stroke-width="2.4"
              class="text-[var(--accent)]"
            />
          </button>
        </div>
      </fieldset>

      <component
        :is="customEditor"
        v-if="customEditor"
        :draft="draft"
        :language="language"
        :t="t"
        @update-field="update"
      />
      <template v-for="field in fields" v-else :key="field.key">
        <div>
          <label class="studio-section-label ml-1" :for="`field-${field.key}`">{{
            t(field.labelKey)
          }}</label>

          <!-- text：长内容使用 textarea，如便签 -->
          <textarea
            v-if="field.kind === 'textarea'"
            :id="`field-${field.key}`"
            :ref="
              (element) => {
                if (field === fields[0]) firstInput = element as HTMLTextAreaElement;
              }
            "
            class="studio-input !py-3.5 h-32 resize-none"
            :maxlength="field.maxLength"
            :value="String(draft[field.key] ?? '')"
            :placeholder="field.placeholderKey ? t(field.placeholderKey) : ''"
            @input="update(field.key, ($event.target as HTMLTextAreaElement).value)"
          />
          <input
            v-else-if="field.kind === 'text'"
            :id="`field-${field.key}`"
            :ref="
              (element) => {
                if (field === fields[0]) firstInput = element as HTMLInputElement;
              }
            "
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
            :aria-invalid="invalidField === field.key"
            class="studio-input !py-3.5"
            :value="dateTimeInputValue(String(draft[field.key] ?? ''))"
            @input="updateDate(field.key, $event)"
          />

          <!-- select：参考实现使用全宽分段行，而非原生 select -->
          <div
            v-else-if="field.kind === 'select'"
            class="overflow-hidden rounded-xl border border-transparent bg-black/40"
          >
            <button
              v-for="(option, index) in field.options"
              :key="option.value"
              type="button"
              class="flex w-full items-center justify-between px-5 py-4 text-[14px] font-medium transition-colors"
              :class="[
                index < field.options.length - 1 ? 'border-b border-transparent' : '',
                draft[field.key] === option.value
                  ? 'bg-white/5 text-white/90'
                  : 'text-white/50 hover:bg-white/5 hover:text-white/90',
              ]"
              :aria-pressed="draft[field.key] === option.value"
              @click="update(field.key, option.value)"
            >
              <span>{{ t(option.labelKey) }}</span>
              <StudioIcon
                v-if="draft[field.key] === option.value"
                name="check"
                variant="line"
                :size="14"
                :stroke-width="2.4"
                class="text-[var(--accent)]"
              />
            </button>
          </div>

          <!-- 颜色 -->
          <div v-else-if="field.kind === 'color'" class="flex gap-3">
            <button
              v-for="color in field.options"
              :key="color.value"
              type="button"
              class="h-8 w-8 rounded-full transition-transform hover:scale-110"
              :class="
                draft[field.key] === color.value
                  ? 'scale-110'
                  : ''
              "
              :style="{ backgroundColor: color.color }"
              :aria-label="t(color.labelKey)"
              @click="update(field.key, color.value)"
            />
          </div>
        </div>
      </template>

      <div
        v-if="!customEditor && fields.length === 0 && definition?.layout.sizes.length === 1"
        class="rounded-xl border border-transparent bg-black/20 p-4"
      >
        <p class="text-[13px] leading-relaxed text-white/50">{{ t('widget.config.none') }}</p>
      </div>

      <button type="button" class="studio-primary-button w-full !py-3.5 !text-[14px]" @click="save">
        {{ t('desktop.save') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watchEffect,
} from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import type { DesktopItem, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { getWidgetDefinition, normalizeWidgetConfig } from '../registry';
import type { WidgetConfigSaveState } from '../contract';
import { UiIcon } from '@/shared/icons';

const props = defineProps<{
  item: DesktopItem;
  language: string;
  timeZone?: string;
  t: Translate;
  saveState: WidgetConfigSaveState;
}>();
const emit = defineEmits<{ save: [itemId: string, config: WidgetConfig, size?: WidgetSize] }>();

const definition = computed(() => getWidgetDefinition(props.item.widgetType ?? 'clock'));
const fields = computed(() => definition.value?.config.fields ?? []);
const customEditor = computed(() => {
  const load = definition.value?.configEditor;
  return load ? defineAsyncComponent(load) : undefined;
});
const draft = ref<Record<string, unknown>>({
  ...(props.item.widgetType !== 'countdown' ? definition.value?.config.default?.() : undefined),
  ...props.item.widgetConfig,
});
const selectedSize = ref<WidgetSize>();
const editorStatus = ref<{
  canSave: boolean;
  validating: boolean;
  beforeSave?: () => Promise<boolean>;
}>({ canSave: !customEditor.value, validating: false });
watchEffect(() => {
  props.saveState.canSave = editorStatus.value.canSave;
  props.saveState.validating = editorStatus.value.validating;
});
const toastKey = `widget-config-date:${props.item.id}`;
const firstInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);

onMounted(() => {
  props.saveState.save = save;
  void nextTick(() => firstInput.value?.focus());
});
onBeforeUnmount(() => {
  if (props.saveState.save === save) props.saveState.save = undefined;
  dismissToastKey(toastKey);
});

function update(key: string, value: unknown): void {
  draft.value = { ...draft.value, [key]: value };
}

async function save(): Promise<void> {
  const { saveState } = props;
  const entry = definition.value;
  if (!entry || !editorStatus.value.canSave || editorStatus.value.validating || saveState.saving)
    return;
  const snapshot = draft.value;
  saveState.saving = true;
  try {
    const validation = entry.config.validate?.(snapshot);
    const error = validation instanceof Promise ? await validation : validation;
    if (saveState.save !== save || snapshot !== draft.value || !editorStatus.value.canSave) return;
    if (error) {
      showToast(props.t(error.messageKey), { kind: 'warning', key: toastKey });
      return;
    }
    if (editorStatus.value.beforeSave && !(await editorStatus.value.beforeSave())) return;
    if (saveState.save !== save || snapshot !== draft.value || !editorStatus.value.canSave) return;
    const config = normalizeWidgetConfig(
      { ...snapshot, widgetType: entry.type } as WidgetConfig,
      props.item.widgetSize,
    );
    if (selectedSize.value) emit('save', props.item.id, config, selectedSize.value);
    else emit('save', props.item.id, config);
  } finally {
    saveState.saving = false;
  }
}
</script>

<template>
  <div
    class="meowv-os-scrollbar h-full w-full overflow-y-auto text-[var(--text)]"
    :class="definition?.config.compact ? 'p-5' : 'p-6 sm:p-8'"
    data-widget-config
  >
    <div class="space-y-5">
      <component
        :is="customEditor"
        v-if="customEditor"
        :draft="draft"
        :size="item.widgetSize"
        :language="language"
        :time-zone="timeZone"
        :t="t"
        @update-field="update"
        @update-size="selectedSize = $event"
        @save-status="editorStatus = $event"
      />
      <template v-for="field in fields" v-else :key="field.key">
        <div>
          <label class="meowv-os-section-label ml-1" :for="`field-${field.key}`">{{
            t(field.labelKey)
          }}</label>

          <!-- 长文本使用 textarea。 -->
          <textarea
            v-if="field.kind === 'textarea'"
            :id="`field-${field.key}`"
            :ref="
              (element) => {
                if (field === fields[0]) firstInput = element as HTMLTextAreaElement;
              }
            "
            class="meowv-os-input !py-3.5 h-32 resize-none"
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
            :maxlength="field.maxLength"
            class="meowv-os-input !py-3.5"
            :value="String(draft[field.key] ?? '')"
            :placeholder="field.placeholderKey ? t(field.placeholderKey) : ''"
            @input="update(field.key, ($event.target as HTMLInputElement).value)"
          />

          <!-- select：参考实现使用全宽分段行，而非原生 select -->
          <div
            v-else-if="field.kind === 'select'"
            class="overflow-hidden rounded-xl border border-transparent bg-[var(--meowv-os-input-bg)]"
          >
            <button
              v-for="(option, index) in field.options"
              :key="option.value"
              type="button"
              class="flex w-full items-center justify-between px-5 py-4 text-(length:--text-body-size) font-medium transition-colors"
              :class="[
                index < field.options.length - 1 ? 'border-b border-transparent' : '',
                draft[field.key] === option.value
                  ? 'bg-[var(--meowv-os-selected)] text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--meowv-os-tile)] hover:text-[var(--text)]',
              ]"
              :aria-pressed="draft[field.key] === option.value"
              @click="update(field.key, option.value)"
            >
              <span>{{ t(option.labelKey) }}</span>
              <UiIcon
                v-if="draft[field.key] === option.value"
                name="confirm"
                :size="14"
                :stroke="2.4"
                class="text-[var(--meowv-os-accent)]"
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
              :class="draft[field.key] === color.value ? 'scale-110' : ''"
              :style="{ backgroundColor: color.color }"
              :aria-label="t(color.labelKey)"
              @click="update(field.key, color.value)"
            />
          </div>
        </div>
      </template>

      <div
        v-if="!customEditor && fields.length === 0"
        class="rounded-xl border border-transparent bg-[var(--meowv-os-input-bg)] p-4"
      >
        <p class="text-(length:--text-control-size) leading-relaxed text-[var(--text-muted)]">
          {{ t('widget.config.none') }}
        </p>
      </div>
    </div>
  </div>
</template>

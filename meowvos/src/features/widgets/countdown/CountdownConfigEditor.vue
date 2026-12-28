<script setup lang="ts">
import { computed, inject, onMounted, ref, useId, watch, watchEffect } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { themes, styles, repeats, hexColor } from './appearance';
import { photoKey, thumbnail, useCountdownPhoto } from './photo';
import type { DesktopItem } from '@/domain/desktop';
import DatePicker from '@/shared/ui/date-picker/DatePicker.vue';
import TimePicker from '@/shared/ui/time-picker/TimePicker.vue';
import type { WidgetConfigEditorProps } from '../contract';
import { dateTimeInputIso, dateTimeInputValue } from '../runtime/dateTime';
import { limitCountdownName } from './countdownConfig';
import CountdownWidget from './CountdownWidget.vue';

const props = defineProps<WidgetConfigEditorProps>();
const emit = defineEmits<{
  'update-size': [size: (typeof sizes)[number]];
  'update-field': [key: string, value: unknown];
  'save-status': [
    status: { canSave: boolean; validating: boolean; beforeSave?: () => Promise<boolean> },
  ];
}>();
const boot = inject(BOOT_RESULT_KEY, undefined);
const sizes = ['mini', 'small', 'medium'] as const;
const size = ref(sizes.find((value) => value === props.size) ?? 'medium');
const tab = ref<'event' | 'look'>('event');
const icons = ['❤️', '🎂', '✈️', '🌱', '🎓', '🏝️', '💍', '🎯', '🎉', '🏠', '🐈', '⭐'];
const label = (key: string) => props.t('widget.countdown.' + key);
const calendar = computed(() => props.draft.countMode === 'calendar');
const fileInput = ref<HTMLInputElement>();
const busy = ref(false);
const failed = ref(false);
const pending = ref('');
const photoId = computed(() => String(props.draft.photoId ?? ''));
const savedPhoto = useCountdownPhoto(() => photoId.value);
const storage = boot?.scopeStorage.value;
async function selectPhoto(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  busy.value = true;
  failed.value = false;
  try {
    const data = await thumbnail(file);
    const key = crypto.randomUUID();
    pending.value = data;
    emit('update-field', 'photoId', key);
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
function removePhoto() {
  pending.value = '';
  failed.value = false;
  emit('update-field', 'photoId', undefined);
}
async function beforeSave() {
  if (!storage || storage !== boot?.scopeStorage.value) {
    failed.value = true;
    tab.value = 'look';
    return false;
  }
  try {
    await storage.set(photoKey(photoId.value), pending.value);
    return storage === boot?.scopeStorage.value;
  } catch {
    failed.value = true;
    tab.value = 'look';
    return false;
  }
}
function chooseStyle(value: string) {
  if (value === 'ring' && !props.draft.startedAt)
    emit('update-field', 'startedAt', new Date().toISOString());
  emit('update-field', 'appearance', value);
}
const id = useId();
const nameInput = ref<HTMLInputElement>();
const eventName = computed(() => String(props.draft.eventName ?? ''));
const initialValue = dateTimeInputValue(props.draft.targetDate, props.timeZone);
const date = ref(initialValue.slice(0, 10));
const time = ref(initialValue.slice(11));
const valid = computed(() => !!dateTimeInputValue(props.draft.targetDate, props.timeZone));
const today = computed(() =>
  dateTimeInputValue(new Date().toISOString(), props.timeZone).slice(0, 10),
);
const previewItem = computed<DesktopItem>(() => ({
  id,
  title: '',
  type: 'widget',
  widgetType: 'countdown',
  widgetConfig: {
    ...props.draft,
    widgetType: 'countdown',
    eventName: eventName.value,
    targetDate: String(props.draft.targetDate ?? ''),
  },
}));

watch(
  () => props.timeZone,
  (timeZone) => {
    const value = dateTimeInputValue(props.draft.targetDate, timeZone);
    if (!value) return;
    date.value = value.slice(0, 10);
    time.value = value.slice(11);
  },
);
watchEffect(() =>
  emit('save-status', {
    canSave: valid.value && !busy.value,
    validating: busy.value,
    beforeSave: pending.value ? beforeSave : undefined,
  }),
);
onMounted(() => nameInput.value?.focus());

function updateName(event: Event): void {
  if ((event as InputEvent).isComposing) return;
  const input = event.target as HTMLInputElement;
  const name = limitCountdownName(input.value);
  if (input.value !== name) input.value = name;
  emit('update-field', 'eventName', name);
}

function toggleCalendar() {
  if (!calendar.value && !valid.value) updateTarget('time', '00:00');
  emit('update-field', 'countMode', calendar.value ? 'exact' : 'calendar');
}
function updateTarget(field: 'date' | 'time', value: string): void {
  const input = field === 'date' ? date : time;
  if (input.value === value) return;
  input.value = value;
  if (props.draft.startedAt) emit('update-field', 'startedAt', new Date().toISOString());
  emit(
    'update-field',
    'targetDate',
    dateTimeInputIso(`${date.value}T${time.value}`, props.timeZone) ?? '',
  );
}
</script>

<template>
  <div class="countdown-editor space-y-4">
    <div class="preview">
      <div class="sample" :class="size">
        <CountdownWidget
          :item="previewItem"
          :size="size"
          :language="language"
          :time-zone="timeZone"
          :t="t"
          :photo-preview="pending || savedPhoto"
        />
      </div>
      <div class="choices vertical" role="group" :aria-label="label('size')">
        <button
          v-for="value in sizes"
          :key="value"
          type="button"
          :aria-pressed="size === value"
          @click="
            size = value;
            emit('update-size', value);
          "
        >
          {{ label(value) }}
        </button>
      </div>
    </div>
    <div class="choices">
      <button
        v-for="key in ['event', 'look'] as const"
        :key="key"
        type="button"
        :aria-pressed="tab === key"
        @click="tab = key"
      >
        {{ label(key) }}
      </button>
    </div>
    <div v-show="tab === 'event'" class="space-y-3">
      <div>
        <label class="meowv-os-section-label ml-1" :for="`${id}-event-name`">{{
          t('widget.countdown.eventName')
        }}</label>
        <input
          :id="`${id}-event-name`"
          ref="nameInput"
          class="meowv-os-input"
          name="eventName"
          type="text"
          :value="eventName"
          :placeholder="t('widget.countdown.unnamed')"
          @input="updateName"
          @compositionend="updateName"
        />
      </div>

      <div :class="{ 'countdown-editors': !calendar }">
        <DatePicker
          name="targetDate"
          :label="t('widget.countdown.targetDate')"
          required
          :model-value="date"
          :today="today"
          :language="language"
          :t="t"
          :invalid="!valid"
          :described-by="!valid ? `${id}-date-error` : undefined"
          @update:model-value="updateTarget('date', $event)"
        />
        <TimePicker
          v-if="!calendar"
          name="targetTime"
          :label="t('widget.countdown.targetTime')"
          required
          :model-value="time"
          :t="t"
          :invalid="!valid"
          :described-by="!valid ? `${id}-date-error` : undefined"
          @update:model-value="updateTarget('time', $event)"
        />
      </div>
      <p v-if="!valid" :id="`${id}-date-error`" class="text-xs text-[var(--meowv-os-danger)]">
        {{ t('widget.config.invalidDate') }}
      </p>

      <div class="choices" role="group" :aria-label="label('repeat')">
        <button
          v-for="value in repeats"
          :key="value"
          type="button"
          :aria-pressed="(draft.repeat ?? 'none') === value"
          @click="emit('update-field', 'repeat', value)"
        >
          {{ label(value) }}
        </button>
      </div>
      <div class="options">
        <label
          ><input type="checkbox" :checked="calendar" @change="toggleCalendar" />{{
            label('calendar')
          }}</label
        >
        <label v-if="!calendar && draft.appearance !== 'minimal'"
          ><input
            type="checkbox"
            :checked="draft.clockDisplay !== 'hide'"
            @change="
              emit('update-field', 'clockDisplay', draft.clockDisplay === 'hide' ? 'show' : 'hide')
            "
          />{{ label('clock') }}</label
        >
      </div>
      <label class="block"
        ><span class="meowv-os-section-label">{{ label('message') }}</span>
        <input
          class="meowv-os-input"
          name="message"
          maxlength="60"
          :value="draft.message ?? ''"
          @input="emit('update-field', 'message', ($event.target as HTMLInputElement).value)"
        />
      </label>
    </div>
    <div v-show="tab === 'look'" class="space-y-3">
      <div class="choices" role="group" :aria-label="label('style')">
        <button
          v-for="value in styles"
          :key="value"
          type="button"
          :aria-pressed="(draft.appearance ?? 'classic') === value"
          @click="chooseStyle(value)"
        >
          {{ label(value) }}
        </button>
      </div>
      <p v-if="draft.appearance === 'ring'" class="hint">{{ label('ringHint') }}</p>
      <div>
        <div class="meowv-os-section-label">{{ label('emoji') }}</div>
        <div class="icons">
          <button
            v-for="icon in icons"
            :key="icon"
            type="button"
            :aria-pressed="draft.emoji === icon"
            @click="emit('update-field', 'emoji', draft.emoji === icon ? '' : icon)"
          >
            {{ icon }}
          </button>
        </div>
      </div>
      <div>
        <div class="meowv-os-section-label">{{ label('theme') }}</div>
        <div class="palette">
          <button
            v-for="(fill, key) in themes"
            :key="key"
            type="button"
            :aria-pressed="(draft.background ?? 'glass') === key"
            :title="label(key)"
            :aria-label="label(key)"
            :style="{ background: fill || 'var(--meowv-os-input-bg)' }"
            @click="emit('update-field', 'background', key)"
          >
            <span v-if="key === 'glass'">∅</span>
          </button>
          <label
            :title="label('custom')"
            :class="{ selected: hexColor.test(String(draft.background)) }"
            :style="{
              background: hexColor.test(String(draft.background))
                ? String(draft.background)
                : undefined,
            }"
            ><input
              type="color"
              :aria-label="label('custom')"
              :value="
                hexColor.test(String(draft.background)) ? String(draft.background) : '#7196ef'
              "
              @input="
                emit('update-field', 'background', ($event.target as HTMLInputElement).value)
              "
          /></label>
        </div>
      </div>
      <input
        ref="fileInput"
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        @change="selectPhoto"
      />
      <div class="choices">
        <button type="button" :disabled="busy" @click="fileInput?.click()">
          {{ label('photo') }}
        </button>
        <button v-if="photoId" type="button" :disabled="busy" @click="removePhoto">
          {{ label('remove') }}
        </button>
      </div>
      <p role="status" class="hint" :class="{ 'text-red-500': failed }">
        {{ label(failed ? 'failed' : photoId && !pending && !savedPhoto ? 'missing' : 'local') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.countdown-editor {
  container-type: inline-size;
}
.countdown-editors {
  display: grid;
  grid-template-columns: minmax(0, 65fr) minmax(0, 35fr);
  gap: 10px;
}
@container (width < 260px) {
  .countdown-editors {
    grid-template-columns: minmax(0, 1fr);
  }
}

.preview,
.options,
.choices,
.palette,
.icons {
  display: flex;
  align-items: center;
  gap: 4px;
}
.preview {
  justify-content: space-evenly;
  min-height: 108px;
}
.sample {
  background: var(--meowv-os-input-bg);
  border-radius: var(--radius-widget);
  width: min(68%, 220px);
  aspect-ratio: 2.1;
}
.sample.mini,
.sample.medium {
  aspect-ratio: 1;
  width: min(68%, 160px);
}
.sample.mini {
  width: min(68%, 88px);
}
.choices {
  padding: 3px;
  border-radius: 12px;
  background: var(--meowv-os-input-bg);
  font-size: 13px;
}
.vertical {
  flex-direction: column;
}
.choices button,
.icons button {
  flex: 1;
  border-radius: 9px;
  min-height: 29px;
  padding: 3px;
  cursor: pointer;
}
.vertical button {
  padding-inline: 10px;
}
button:hover {
  background: var(--meowv-os-hover);
}
.choices [aria-pressed='true'],
.icons [aria-pressed='true'] {
  background: var(--meowv-os-selected);
  color: var(--meowv-os-accent);
  font-weight: 600;
}
.options,
.icons,
.palette {
  justify-content: space-between;
  flex-wrap: wrap;
}
.options label,
.hint {
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 5px;
}
.hint {
  color: var(--text-secondary);
}
.icons {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  font-size: 18px;
}
.palette {
  padding: 4px;
}
.palette > * {
  width: min(11%, 32px);
  aspect-ratio: 1;
  border-radius: 50%;
  cursor: pointer;
}
.palette [aria-pressed='true'],
.palette .selected {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: 2px;
}
.palette label:focus-within {
  scale: 1.1;
}
.palette label {
  background: conic-gradient(#ff7889, #ffdd71, #60deb7, #729aff, #ea8df1, #ff7889);
  overflow: hidden;
}
.palette input {
  opacity: 0;
  width: 100%;
  height: 100%;
  cursor: pointer;
}
</style>

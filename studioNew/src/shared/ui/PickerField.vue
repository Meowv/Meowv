<script setup lang="ts">
import { ref, useId, useTemplateRef } from 'vue';
import { UiIcon } from '@/shared/icons';
import PickerPopover from './PickerPopover.vue';

const props = defineProps<{
  label: string;
  name?: string;
  placeholder: string;
  icon: 'calendar' | 'clock';
  invalid?: boolean;
  describedBy?: string;
  required?: boolean;
}>();
const model = defineModel<string>({ required: true });
const id = useId();
const panelId = `${id}-picker`;
const anchor = useTemplateRef('anchor');
const input = useTemplateRef('input');
const opened = ref(false);
const focusPanel = ref(false);

function open(focus = false): void {
  if (opened.value && focus) {
    document
      .getElementById(panelId)
      ?.querySelector<HTMLElement>('[data-picker-focus]')
      ?.focus({ preventScroll: true });
    return;
  }
  focusPanel.value = focus;
  opened.value = true;
}

function close(restoreFocus = false): void {
  opened.value = false;
  if (restoreFocus) input.value?.focus({ preventScroll: true });
}

function commitText(event?: KeyboardEvent): void {
  if (event?.isComposing) return;
  event?.preventDefault();
  model.value = model.value.trim();
  if (event) close();
}

function choose(value: string, dismiss = false): void {
  model.value = value;
  if (dismiss) close(true);
}
</script>

<template>
  <div>
    <label class="studio-section-label ml-1" :for="id">{{ label }}</label>
    <div ref="anchor" class="picker-field">
      <input
        :id="id"
        ref="input"
        v-model="model"
        class="studio-input"
        :name="name"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="placeholder"
        :required="required"
        :aria-invalid="invalid"
        :aria-describedby="describedBy"
        aria-haspopup="dialog"
        aria-keyshortcuts="ArrowDown"
        :aria-expanded="opened"
        :aria-controls="opened ? panelId : undefined"
        @click="open()"
        @keydown.down.prevent="open(true)"
        @keydown.enter="commitText"
        @blur="commitText()"
      />
      <button
        class="picker-field-button"
        type="button"
        tabindex="-1"
        :aria-label="label"
        aria-haspopup="dialog"
        :aria-expanded="opened"
        :aria-controls="opened ? panelId : undefined"
        @click="opened ? close(true) : open(true)"
      >
        <UiIcon :name="icon" :size="17" />
      </button>
    </div>
    <PickerPopover
      v-if="anchor"
      :id="panelId"
      :open="opened"
      :anchor="anchor"
      :label="label"
      :focus-panel="focusPanel"
      @close="close"
    >
      <slot :choose="choose" />
    </PickerPopover>
  </div>
</template>

<style scoped>
.picker-field {
  position: relative;
}
.picker-field .studio-input {
  padding-inline: 10px 34px;
  font-variant-numeric: tabular-nums;
}
.picker-field-button {
  position: absolute;
  inset: 0 4px 0 auto;
  display: grid;
  width: 30px;
  place-items: center;
  color: var(--text-secondary);
  border-radius: 8px;
}
.picker-field-button:hover {
  color: var(--text);
  background: var(--studio-hover);
}
</style>

<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref } from 'vue';
import { UiIcon } from '@/shared/icons';

const props = withDefaults(
  defineProps<{
    hint?: string;
    type: 'pdf' | 'image' | 'video';
    accept: string;
    multiple?: boolean;
    disabled?: boolean;
  }>(),
  { multiple: true, disabled: false },
);
const emit = defineEmits<{ files: [File[]] }>();

const picker = ref<HTMLInputElement>();
const pickLabel = computed(() =>
  props.type === 'pdf'
    ? defaultT('tools.choosePdf')
    : props.type === 'video'
      ? defaultT('tools.chooseVideo')
      : defaultT('common.chooseImages'),
);
const icon = computed(() =>
  props.type === 'pdf' ? 'pdf' : props.type === 'video' ? 'film' : 'image',
);

function select(files?: FileList | null) {
  if (files?.length) emit('files', [...files]);
  if (picker.value) picker.value.value = '';
}
</script>
<template>
  <div class="drop-hint">
    <button
      type="button"
      class="drop-logo"
      :aria-label="pickLabel"
      :title="pickLabel + defaultT('tools.orDropOrPaste')"
      :disabled="disabled"
      @click="picker?.click()"
    >
      <UiIcon :name="icon" :size="32" />
    </button>
    <input
      ref="picker"
      hidden
      type="file"
      :accept="accept"
      :multiple="multiple"
      @change="select(picker?.files)"
    />
    <div class="drop-copy">
      <strong
        >{{ defaultT('tools.dropOrPaste')
        }}{{
          type === 'pdf'
            ? ' PDF'
            : type === 'image'
              ? defaultT('common.images')
              : defaultT('common.video')
        }}</strong
      >
      <small>{{
        type === 'pdf'
          ? hint
          : type === 'image'
            ? defaultT('tools.multipleImageHint')
            : defaultT('tools.videoClipHint')
      }}</small>
    </div>
  </div>
</template>
<style scoped>
.drop-hint {
  display: flex;
  grid-column: 1/-1;
  width: 100%;
  height: 100%;
  min-height: 120px;
  gap: 16px;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  /* 底部多留内边距，让内容落在略偏上的视觉中心，而不是死板的正中央。 */
  padding: 24px 32px max(8%, 40px);
  border: 1px dashed color-mix(in srgb, var(--text-secondary) 45%, transparent);
  border-radius: var(--radius-card);
  background: transparent;
  transition: border-color 0.15s ease;
}
.drop-hint:hover {
  border-color: var(--accent);
}
.drop-copy {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  max-width: 340px;
  text-align: left;
}
.drop-copy strong {
  font-size: var(--text-body-size);
}
.drop-copy small {
  color: var(--text-secondary);
  line-height: 1.5;
}
.drop-logo {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  padding: 14px;
  border: 0;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
  cursor: pointer;
  transition:
    background 0.15s ease,
    transform 0.15s ease;
}
.drop-logo:hover:not(:disabled),
.drop-logo:focus-visible {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
}
.drop-logo:hover:not(:disabled) {
  transform: scale(1.05);
}
.drop-logo:disabled {
  opacity: 0.45;
  cursor: default;
}
.drop-hint svg {
  color: var(--accent);
}
</style>

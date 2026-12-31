<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref } from 'vue';
withDefaults(
  defineProps<{
    accept: string;
    label: string;
    multiple?: boolean;
    disabled?: boolean;
    primary?: boolean;
  }>(),
  { primary: true },
);
const emit = defineEmits<{ files: [File[]] }>();
const picker = ref<HTMLInputElement>();
function select(files?: FileList | null) {
  if (files?.length) emit('files', [...files]);
  if (picker.value) picker.value.value = '';
}
defineExpose({ open: () => picker.value?.click() });
</script>
<template>
  <input
    ref="picker"
    hidden
    type="file"
    :multiple="multiple"
    :accept="accept"
    @change="select(picker?.files)"
  />
  <button
    :class="{ primary }"
    :disabled="disabled"
    :title="defaultT('tools.clickToSelectDropOrPaste')"
    @click="picker?.click()"
    @dragover.prevent.stop
    @drop.prevent.stop="select($event.dataTransfer?.files)"
    @paste.stop="select($event.clipboardData?.files)"
  >
    {{ label }}
  </button>
</template>

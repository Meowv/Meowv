<script setup lang="ts">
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
    title="点击选择，或拖放、粘贴文件到这里"
    @click="picker?.click()"
    @dragover.prevent.stop
    @drop.prevent.stop="select($event.dataTransfer?.files)"
    @paste.stop="select($event.clipboardData?.files)"
  >
    {{ label }}
  </button>
</template>

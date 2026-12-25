<script setup lang="ts">
import { ref } from 'vue';
import ImportFiles from './ImportFiles.vue';
import { canvas } from '../shared/files';
const image = defineModel<HTMLCanvasElement>();
const error = ref('');
async function read([file]: File[]) {
  if (!file) return;
  try {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 ** 2) throw Error();
    const b = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 800 / Math.max(b.width, b.height));
      const ctx = canvas(b.width * scale, b.height * scale);
      ctx.drawImage(b, 0, 0, ctx.canvas.width, ctx.canvas.height);
      image.value = ctx.canvas;
      error.value = '';
    } finally {
      b.close();
    }
  } catch {
    error.value = '请选择 8 MiB 以内的 PNG、JPEG 或 WebP';
  }
}
</script>
<template>
  <ImportFiles accept="image/png,image/webp,image/jpeg" label="图片水印" @files="read" /><button
    v-if="image"
    @click="image = undefined"
  >
    移除图片水印</button
  ><small v-if="error" role="alert">{{ error }}</small>
</template>

<script setup lang="ts">
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import ImportFiles from './ImportFiles.vue';
import { canvas } from '../shared/files';
const image = defineModel<HTMLCanvasElement>();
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
    } finally {
      b.close();
    }
  } catch {
    showToast(defaultT('tools.chooseAPngJpegOrWebp'), {
      kind: 'error',
      key: 'tools-mark-image-error',
    });
  }
}
</script>
<template>
  <ImportFiles
    accept="image/png,image/webp,image/jpeg"
    :label="defaultT('tools.imageWatermark')"
    @files="read"
  /><button v-if="image" @click="image = undefined">
    {{ defaultT('tools.removeImageWatermark') }}
  </button>
</template>

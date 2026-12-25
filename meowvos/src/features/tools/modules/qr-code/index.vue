<script setup lang="ts">
import { ref } from 'vue';
import { canvas } from '../../shared/files';
import ImportFiles from '../../components/ImportFiles.vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.level ??= 'M';
const status = ref('');
async function generate() {
  try {
    d.src = await (
      await import('qrcode')
    ).toDataURL(d.text, { errorCorrectionLevel: d.level, width: 640 });
    status.value = '';
  } catch {
    status.value = '无法生成，请缩短内容';
  }
}
async function read([file]: File[]) {
  if (!file) return;
  try {
    if (file.size > 16 * 1024 ** 2 || !/^image\/(jpeg|webp|png)$/.test(file.type)) throw Error();
    const b = await createImageBitmap(file);
    try {
      const ctx = canvas(b.width, b.height);
      ctx.drawImage(b, 0, 0);
      const result = (await import('jsqr')).default(
        ctx.getImageData(0, 0, b.width, b.height).data,
        b.width,
        b.height,
      );
      if (!result) throw Error();
      d.text = result.data;
      d.src = '';
      emit('dirty', true);
      status.value = '已识别';
    } finally {
      b.close();
    }
  } catch {
    status.value = '未识别到二维码，请使用清晰的 PNG、WebP 或 JPEG';
  }
}
</script>
<template>
  <div class="bar">
    <label
      >纠错<select v-model="d.level">
        <option v-for="level in ['L', 'M', 'Q', 'H']" :key="level">{{ level }}</option>
      </select></label
    ><button class="primary" :disabled="!d.text" @click="generate">生成</button
    ><ImportFiles label="识别图片" accept="image/*" @files="read" /><a
      v-if="d.src"
      :href="d.src"
      download="qr.png"
      >保存 PNG</a
    >{{ status }}
  </div>
  <div class="columns">
    <textarea
      v-model="d.text"
      placeholder="输入内容，或粘贴二维码图片"
      @input="
        d.src = '';
        emit('dirty', true);
      "
      @paste="read(Array.from($event.clipboardData?.files ?? []))"
    /><img v-if="d.src" :src="d.src" style="max-height: 280px; margin: auto" alt="二维码" />
  </div>
</template>

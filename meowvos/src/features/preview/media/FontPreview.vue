<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';
import { defaultT as t } from '@/i18n';

const props = defineProps<{ file: File }>();
const emit = defineEmits<{ ready: []; failed: [] }>();
const family = 'preview-font-' + useId();
const loaded = ref(false);
const sample = ref('');
const size = ref(48);
let disposed = false;
let face: FontFace | undefined;

onMounted(async () => {
  try {
    const bytes = await props.file.arrayBuffer();
    if (disposed) return;
    const font = await new FontFace(family, bytes).load();
    if (disposed) return;
    document.fonts.add(font);
    face = font;
    loaded.value = true;
    emit('ready');
  } catch {
    if (!disposed) emit('failed');
  }
});
onBeforeUnmount(() => {
  disposed = true;
  if (face) document.fonts.delete(face);
});
function reset() {
  size.value = 48;
  sample.value = '';
}
</script>
<template>
  <section class="specimen">
    <p v-if="!loaded" role="status">{{ t('preview.loading') }}</p>
    <template v-else>
      <header>
        <input
          v-model="sample"
          type="text"
          maxlength="256"
          :placeholder="t('preview.fontSample')"
          :aria-label="t('preview.fontSample')"
          spellcheck="false"
          autocomplete="off"
        />
        <label
          >{{ t('preview.fontSize')
          }}<input v-model.number="size" type="range" min="12" max="96" /><output
            >{{ size }} px</output
          ></label
        >
        <button class="meowv-os-secondary-button" @click="reset">
          {{ t('preview.fontReset') }}
        </button>
      </header>
      <article :style="{ fontFamily: family }">
        <div class="sample" :style="{ fontSize: size + 'px' }" dir="auto">
          {{ sample || 'Aa Bb 123' }}
        </div>
        <div>{{ t('preview.fontExample') }}</div>
        <div>ABCDEFGHIJKLMNOPQRSTUVWXYZ</div>
        <div>abcdefghijklmnopqrstuvwxyz</div>
        <div>0123456789 &amp; @ # % ? !</div>
      </article>
      <small>{{ t('preview.fontFallback') }}</small>
    </template>
  </section>
</template>
<style scoped>
.specimen {
  padding: 16px;
  container-type: inline-size;
}
header,
label {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  flex-wrap: wrap;
}
input[type='text'] {
  flex: 1 1 180px;
  min-width: 0;
  padding: 8px 12px;
  background: var(--meowv-os-hover);
  border-radius: 9px;
  color: inherit;
}
label {
  flex: 1 1 180px;
  font-size: 13px;
  white-space: nowrap;
}
input[type='range'] {
  min-width: 0;
  width: 0;
  flex: 1;
  accent-color: var(--meowv-os-accent);
}
output {
  min-width: 38px;
  font-variant-numeric: tabular-nums;
}
article {
  font-size: clamp(17px, 4cqi, 30px);
  line-height: 1.65;
  overflow-wrap: anywhere;
  user-select: text;
  margin: 18px 0;
}
.sample {
  white-space: pre-wrap;
  background: var(--meowv-os-hover);
  border-radius: 14px;
  padding: clamp(12px, 4cqi, 36px);
  margin-bottom: 20px;
  text-align: center;
  line-height: 1.4;
}
small {
  color: var(--text-secondary);
}
</style>

<script setup lang="ts">
import PreviewToolbar from './PreviewToolbar.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { playableGif } from '@/core/files/preview';
import { defaultT as t } from '@/i18n';

const props = defineProps<{
  bitmap: ImageBitmap;
  gif?: File;
  foreground: boolean;
  name: string;
  width: number;
  height: number;
}>();
const emit = defineEmits<{ ready: [canvas: HTMLCanvasElement]; failed: [] }>();
const target = ref<HTMLCanvasElement>();
const zoom = ref(0);
const size = computed(() =>
  zoom.value
    ? {
        width: (props.width * zoom.value) / 100 + 'px',
        height: (props.height * zoom.value) / 100 + 'px',
      }
    : undefined,
);
const pixels = { width: props.bitmap.width, height: props.bitmap.height };
const animation = ref<string>();
const checking = ref(false);
const unavailable = ref(false);
const player = ref<HTMLImageElement>();
let generation = 0;
function stop() {
  generation++;
  player.value?.removeAttribute('src');
  if (animation.value) URL.revokeObjectURL(animation.value);
  animation.value = undefined;
  checking.value = false;
}
async function toggleAnimation() {
  if (animation.value) return stop();
  if (!props.gif || checking.value || !props.foreground) return;
  const current = ++generation;
  checking.value = true;
  try {
    const allowed = await playableGif(props.gif);
    if (current !== generation) return;
    if (allowed)
      animation.value = URL.createObjectURL(props.gif.slice(0, props.gif.size, 'image/gif'));
    else unavailable.value = true;
  } catch {
    if (current === generation) unavailable.value = true;
  } finally {
    if (current === generation) checking.value = false;
  }
}
watch(
  () => props.foreground,
  (active) => {
    if (!active) stop();
  },
);

onMounted(() => {
  const canvas = target.value;
  if (!canvas) return;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas context');
    context.drawImage(props.bitmap, 0, 0);
    // The canvas now owns the pixels; do not keep a duplicate bitmap.
    props.bitmap.close();
    emit('ready', canvas);
  } catch {
    props.bitmap.close();
    emit('failed');
  }
});
onBeforeUnmount(() => {
  stop();
  const canvas = target.value;
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
});
</script>

<template>
  <div class="picture">
    <PreviewToolbar class="picture-tools">
      <select v-model="zoom" :aria-label="t('preview.zoom')">
        <option :value="0">{{ t('preview.fit') }}</option>
        <option
          v-for="value in [25, 50, 75, 100, 125, 150, 200, 300, 400]"
          :key="value"
          :value="value"
        >
          {{ value }}%
        </option>
      </select>
      <button type="button" class="meowv-os-secondary-button" @click="zoom = zoom ? 0 : 100">
        {{ t(zoom ? 'preview.fit' : 'preview.actualSize') }}
      </button>
      <button
        v-if="gif && !unavailable"
        type="button"
        class="meowv-os-secondary-button"
        :disabled="checking"
        @click="toggleAnimation"
      >
        {{ t(animation ? 'preview.stopGif' : 'preview.playGif') }}
      </button>
      <span v-if="unavailable" role="status">{{ t('preview.firstFrame') }}</span>
    </PreviewToolbar>
    <div class="picture-scroll desktop-scrollbar" :data-actual="zoom > 0">
      <canvas
        v-show="!animation"
        ref="target"
        role="img"
        :aria-label="name"
        :width="pixels.width"
        :height="pixels.height"
        :style="size"
      />
      <img
        v-if="animation"
        ref="player"
        :src="animation"
        :style="size"
        :alt="name"
        draggable="false"
        @error="
          stop();
          unavailable = true;
        "
      />
    </div>
  </div>
</template>

<style scoped>
.picture {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

.picture-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: grid;
  place-items: safe center;
  padding: var(--space-2);
}
.picture-scroll :is(canvas, img) {
  display: block;
}
.picture-scroll[data-actual='false'] {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.picture-scroll[data-actual='false'] :is(canvas, img) {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  min-height: 0;
  min-width: 0;
}
.picture-scroll[data-actual='true'] {
  display: block;
}
.picture-scroll[data-actual='true'] :is(canvas, img) {
  max-width: none;
  margin-inline: auto;
}
</style>

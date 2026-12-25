<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import PreviewToolbar from '../shared/PreviewToolbar.vue';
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
const checker = ref(false);
const levels = [25, 50, 75, 100, 125, 150, 200, 300, 400];
function wheel(event: WheelEvent) {
  if (!props.foreground || (!event.ctrlKey && !event.metaKey) || !event.deltaY) return;
  event.preventDefault();
  const current =
    zoom.value ||
    Math.min(
      100,
      (100 * available.value.width) / (turns.value % 2 ? props.height : props.width),
      (100 * available.value.height) / (turns.value % 2 ? props.width : props.height),
    );
  zoom.value =
    event.deltaY < 0
      ? (levels.find((v) => v > current) ?? 400)
      : ([...levels].reverse().find((v) => v < current) ?? 0);
}
const viewport = ref<HTMLElement>();
const available = ref({ width: 0, height: 0 });
const turns = ref(0);
const horizontal = ref(false);
const vertical = ref(false);
const tools = [
  'rotate-left',
  'rotate-right',
  'flip-horizontal',
  'flip-vertical',
  'restore',
] as const;
function transform(tool: (typeof tools)[number]) {
  switch (tool) {
    case 'restore':
      turns.value = zoom.value = 0;
      checker.value = false;
      horizontal.value = vertical.value = false;
      break;
    case 'flip-horizontal':
      horizontal.value = !horizontal.value;
      break;
    case 'flip-vertical':
      vertical.value = !vertical.value;
      break;
    default:
      // 旋转整个当前画面，翻转轴随之互换。
      [horizontal.value, vertical.value] = [vertical.value, horizontal.value];
      turns.value = (turns.value + (tool === 'rotate-left' ? 3 : 1)) % 4;
  }
}
const layout = computed(() => {
  const swapped = turns.value % 2 === 1;
  const width = swapped ? props.height : props.width;
  const height = swapped ? props.width : props.height;
  const box = available.value;
  const factor = zoom.value
    ? zoom.value / 100
    : Math.min(1, box.width / width, box.height / height);
  return {
    frame: { width: width * factor + 'px', height: height * factor + 'px' },
    content: {
      width: props.width * factor + 'px',
      height: props.height * factor + 'px',
      transform: `translate(-50%, -50%) scale(${horizontal.value ? -1 : 1}, ${vertical.value ? -1 : 1}) rotate(${turns.value * 90}deg)`,
    },
    pannable: width * factor > box.width + 1 || height * factor > box.height + 1,
  };
});
let observer: ResizeObserver | undefined;
const drag = ref<{ id: number; x: number; y: number; left: number; top: number }>();
function beginDrag(event: PointerEvent) {
  const el = viewport.value;
  if (
    !el ||
    !props.foreground ||
    !layout.value.pannable ||
    event.button !== 0 ||
    event.pointerType === 'touch' ||
    !event.isPrimary
  )
    return;
  el.setPointerCapture(event.pointerId);
  drag.value = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: el.scrollLeft,
    top: el.scrollTop,
  };
  event.preventDefault();
}
function pan(event: PointerEvent) {
  const start = drag.value;
  const el = viewport.value;
  if (!el || !start || start.id !== event.pointerId) return;
  el.scrollLeft = start.left + start.x - event.clientX;
  el.scrollTop = start.top + start.y - event.clientY;
}
function endDrag() {
  const id = drag.value?.id;
  drag.value = undefined;
  if (id !== undefined && viewport.value?.hasPointerCapture(id))
    viewport.value.releasePointerCapture(id);
}
watch(
  [turns, zoom],
  () => {
    endDrag();
    const el = viewport.value;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  },
  { flush: 'post' },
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
    if (!active) {
      stop();
      endDrag();
    }
  },
);

onMounted(() => {
  const el = viewport.value;
  if (el) {
    const measure = () => {
      available.value = { width: el.clientWidth, height: el.clientHeight };
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }
  }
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
  endDrag();
  observer?.disconnect();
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
        <option v-for="value in levels" :key="value" :value="value">{{ value }}%</option>
      </select>
      <button type="button" class="meowv-os-secondary-button" @click="zoom = zoom ? 0 : 100">
        {{ t(zoom ? 'preview.fit' : 'preview.actualSize') }}
      </button>
      <button
        v-for="tool in tools.slice(0, 2)"
        :key="tool"
        type="button"
        class="meowv-os-secondary-button transform"
        :data-tool="tool"
        :aria-label="t('preview.' + tool)"
        :title="t('preview.' + tool)"
        @click="transform(tool)"
      >
        <UiIcon :name="tool" :size="18" />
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
      <template #more>
        <button
          v-for="tool in tools.slice(2)"
          :key="tool"
          type="button"
          class="meowv-os-secondary-button transform"
          :data-tool="tool"
          :aria-label="t('preview.' + tool)"
          :title="t('preview.' + tool)"
          @click="transform(tool)"
        >
          <UiIcon :name="tool" :size="18" />
        </button>
        <button
          class="transform"
          :title="t('preview.checker')"
          :aria-label="t('preview.checker')"
          :aria-pressed="checker"
          @click="checker = !checker"
        >
          <UiIcon name="layout-grid" :size="18" />
        </button> </template
    ></PreviewToolbar>
    <div
      ref="viewport"
      class="picture-scroll desktop-scrollbar"
      :class="{ pannable: layout.pannable, dragging: drag }"
      @wheel="wheel"
      @pointermove="pan"
      @pointerup="endDrag"
      @pointercancel="endDrag"
      @lostpointercapture="endDrag"
    >
      <div
        class="image-frame"
        :class="{ checker }"
        @dblclick="zoom = zoom === 100 ? 0 : 100"
        :style="layout.frame"
        @pointerdown="beginDrag"
      >
        <canvas
          v-show="!animation"
          ref="target"
          role="img"
          :aria-label="name"
          :width="pixels.width"
          :height="pixels.height"
          :style="layout.content"
        />
        <img
          v-if="animation"
          ref="player"
          :src="animation"
          :style="layout.content"
          :alt="name"
          draggable="false"
          @error="
            stop();
            unavailable = true;
          "
        />
      </div>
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
  display: flex;
}
.checker {
  background: repeating-conic-gradient(#aaa 0 25%, #eee 0 50%) 0 0 / 18px 18px;
}
.image-frame {
  position: relative;
  flex: none;
  margin: auto;
  overflow: hidden;
  user-select: none;
}
.image-frame :is(canvas, img) {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  max-height: none;
  pointer-events: none;
}
.pannable .image-frame {
  cursor: grab;
}
.dragging .image-frame {
  cursor: grabbing;
}
.picture-tools {
  gap: 4px;
}
.picture-tools .transform {
  padding: 4px 6px;
}
</style>

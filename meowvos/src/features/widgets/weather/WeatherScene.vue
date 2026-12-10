<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import type { WeatherIconName } from '@/shared/icons';
import type { WeatherScene } from './weatherScenes';
import { weatherSceneTints } from './weatherScenes';

const props = defineProps<{ scene: WeatherScene; active: boolean; theme: WeatherIconName }>();
const canvas = ref<HTMLCanvasElement>();
const host = ref<HTMLElement>();
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const tint = computed(() => weatherSceneTints[props.scene]);
const precipitation = computed(() => ['drizzle', 'rain', 'storm', 'snow'].includes(props.scene));
const MAX_SCENE_PIXELS = 1_600_000;
let frame = 0;
let observer: ResizeObserver | undefined;
let last = 0;
let width = 0;
let height = 0;

function draw(time: number) {
  frame = requestAnimationFrame(draw);
  if (time - last < 1000 / 30) return;
  last = time;
  const context = canvas.value?.getContext('2d');
  if (!context || !width || !height) return;
  context.clearRect(0, 0, width, height);
  const snow = props.scene === 'snow';
  const count = Math.min(props.scene === 'drizzle' ? 38 : 100, Math.ceil((width * height) / 7200));
  context.strokeStyle = '#b8dbeb';
  context.fillStyle = '#edf8ff';
  context.lineWidth = 0.85;
  for (let index = 0; index < count; index++) {
    const pace = 1 + (index % 5) / 12;
    const y = ((index * 59.3 + time * (snow ? 0.025 : 0.25) * pace) % (height + 25)) - 20;
    const x =
      (((index * 137.5 + Math.sin(y / 60 + index) * (snow ? 12 : 2)) % width) + width) % width;
    context.globalAlpha = 0.12 + (index % 5) * 0.033;
    context.beginPath();
    if (snow) {
      context.arc(x, y, 0.8 + (index % 3) * 0.4, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(x, y);
      context.lineTo(x - 3, y + 9 * pace);
      context.stroke();
    }
  }
}

function measure() {
  const element = canvas.value;
  if (!element || !host.value || !frame) return;
  const rect = host.value.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  const scale = Math.min(
    window.devicePixelRatio || 1,
    1.5,
    Math.sqrt(MAX_SCENE_PIXELS / Math.max(1, width * height)),
  );
  element.width = Math.round(width * scale);
  element.height = Math.round(height * scale);
  element.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
}

function syncAnimation() {
  cancelAnimationFrame(frame);
  frame = 0;
  if (!props.active || document.hidden || reducedMotion?.matches || !precipitation.value) {
    if (canvas.value && width && height) {
      canvas.value.width = 0;
      canvas.value.height = 0;
    }
    width = height = 0;
    return;
  }
  frame = requestAnimationFrame(draw);
  measure();
}

watch([() => props.active, () => props.scene], syncAnimation);
onMounted(() => {
  if (host.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(host.value);
  }
  reducedMotion?.addEventListener?.('change', syncAnimation);
  document.addEventListener('visibilitychange', syncAnimation);
  syncAnimation();
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  observer?.disconnect();
  reducedMotion?.removeEventListener?.('change', syncAnimation);
  document.removeEventListener('visibilitychange', syncAnimation);
});
</script>

<template>
  <div
    ref="host"
    class="weather-scene"
    :data-weather-scene="scene"
    :data-weather-active="active"
    aria-hidden="true"
  >
    <Transition name="weather-sky">
      <div
        :key="scene"
        class="weather-sky weather-palette"
        :data-weather-theme="theme"
        :data-sky="scene"
        :style="{ '--sky-glow': tint }"
      />
    </Transition>
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.weather-scene,
.weather-sky,
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.weather-scene {
  isolation: isolate;
  overflow: hidden;
}
canvas {
  opacity: 0.65;
}
.weather-sky {
  background:
    radial-gradient(
      ellipse at 67% 8%,
      light-dark(
        color-mix(in srgb, var(--sky-glow) 18%, transparent),
        color-mix(in srgb, var(--sky-glow) 24%, transparent)
      ),
      transparent 49%
    ),
    linear-gradient(
      155deg,
      var(--weather-top),
      color-mix(in srgb, var(--weather-bottom) 74%, var(--surface))
    );
}
.weather-sky-enter-active,
.weather-sky-leave-active {
  transition: opacity 260ms var(--ease-out);
}
.weather-sky-enter-from,
.weather-sky-leave-to {
  opacity: 0;
}
.weather-sky-enter-active {
  z-index: 1;
}
.weather-scene canvas {
  z-index: 2;
}
.weather-sky::after {
  position: absolute;
  inset: -15% -12%;
  background:
    radial-gradient(ellipse at 22% 42%, #e2eff01c, transparent 54%),
    radial-gradient(ellipse at 75% 30%, #b7dcef14, transparent 55%),
    radial-gradient(ellipse at 38% 78%, #a4bfd019, transparent 51%);
  animation: weather-drift 36s ease-in-out infinite alternate;
  content: '';
}
.weather-sky[data-sky='sun']::after {
  background: radial-gradient(ellipse at 72% 30%, #fff3af36, transparent 23%);
}
.weather-sky[data-sky='night']::after {
  background:
    radial-gradient(circle at 22% 35%, #edf0ffb3 0 1px, transparent 2px),
    radial-gradient(circle at 63% 37%, #edf0ff80 0 1px, transparent 2px),
    radial-gradient(circle at 79% 23%, #edf0ffb3 0 1px, transparent 2px),
    radial-gradient(circle at 49% 17%, #edf0ff70 0 1px, transparent 2px);
}
.weather-scene[data-weather-active='false'] .weather-sky::after {
  animation-play-state: paused;
}
@keyframes weather-drift {
  to {
    transform: translate3d(5%, -3%, 0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .weather-sky-enter-active,
  .weather-sky-leave-active {
    transition: none;
  }
  .weather-sky::after {
    animation: none;
  }
}
</style>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, useTemplateRef, watch } from 'vue';

const props = defineProps<{ text: string; animated: boolean }>();
const frame = useTemplateRef<HTMLElement>('frame');
const line = useTemplateRef<HTMLElement>('line');
const distance = ref(0);
let observer: ResizeObserver | undefined;

function update() {
  distance.value =
    frame.value && line.value
      ? Math.max(0, Math.ceil(line.value.scrollWidth - frame.value.clientWidth))
      : 0;
}

const animationStyle = computed(() => ({
  '--media-title-travel': `-${distance.value}px`,
  '--media-title-duration': `${3400 + distance.value * 80}ms`,
}));

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(update);
    if (frame.value) observer.observe(frame.value);
    if (line.value) observer.observe(line.value);
  }
  update();
});
watch(() => props.text, update, { flush: 'post' });
onScopeDispose(() => observer?.disconnect());
</script>

<template>
  <span
    ref="frame"
    class="media-scrolling-text"
    :class="{ 'media-scrolling-active': animated && distance > 1 }"
    :title="text"
  >
    <span ref="line" :style="animationStyle">{{ text }}</span>
  </span>
</template>

<style scoped>
.media-scrolling-text {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-scrolling-text > span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}
.media-scrolling-active > span {
  width: max-content;
  overflow: visible;
  animation: media-marquee var(--media-title-duration) linear infinite;
}
:global([inert] .media-scrolling-active > span),
:global([data-dragging] .media-scrolling-active > span) {
  width: auto;
  overflow: hidden;
  animation: none;
}
@keyframes media-marquee {
  0%,
  17% {
    transform: translateX(0);
  }
  50%,
  67% {
    transform: translateX(var(--media-title-travel));
  }
  100% {
    transform: translateX(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-scrolling-active > span {
    width: auto;
    overflow: hidden;
    animation: none;
  }
}
</style>

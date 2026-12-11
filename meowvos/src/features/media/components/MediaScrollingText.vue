<script setup lang="ts">
import { onMounted, onScopeDispose, useTemplateRef, watch } from 'vue';

const props = defineProps<{ text: string; animated: boolean }>();
const frame = useTemplateRef<HTMLElement>('frame');
const line = useTemplateRef<HTMLElement>('line');
let observer: ResizeObserver | undefined;
let motion: MediaQueryList | undefined;
let animation: Animation | undefined;

function update() {
  animation?.cancel();
  animation = undefined;
  if (!frame.value || !line.value || !props.animated || motion?.matches || !line.value.animate)
    return;
  const distance = Math.ceil(line.value.scrollWidth - frame.value.clientWidth);
  if (distance <= 1) return;
  const hold = 1700,
    travel = (distance / 25) * 1000;
  const duration = (hold + travel) * 2;
  animation = line.value.animate(
    [
      { transform: 'translateX(0)', offset: 0 },
      { transform: 'translateX(0)', offset: hold / duration },
      { transform: `translateX(${-distance}px)`, offset: 0.5 },
      { transform: `translateX(${-distance}px)`, offset: 0.5 + hold / duration },
      { transform: 'translateX(0)', offset: 1 },
    ],
    { duration, iterations: Infinity },
  );
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(update);
    if (frame.value) observer.observe(frame.value);
    if (line.value) observer.observe(line.value);
  }
  motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  motion?.addEventListener('change', update);
  update();
});
watch(() => [props.text, props.animated], update, { flush: 'post' });
onScopeDispose(() => {
  observer?.disconnect();
  motion?.removeEventListener('change', update);
  animation?.cancel();
});
</script>

<template>
  <span ref="frame" class="media-scrolling-text" :title="text">
    <span ref="line">{{ text }}</span>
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
  display: inline-block;
  vertical-align: top;
}
</style>

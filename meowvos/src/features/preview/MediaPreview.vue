<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { defaultT as t } from '@/i18n';

const props = defineProps<{
  file: File;
  mime: string;
  kind: 'audio' | 'video';
  name: string;
  foreground: boolean;
}>();
const emit = defineEmits<{ ready: []; failed: [] }>();
const element = ref<HTMLMediaElement>();
const waiting = ref(true);
let url: string | undefined;
let timer: number | undefined;

function clearTimer() {
  if (timer !== undefined) window.clearTimeout(timer);
  timer = undefined;
}
function release() {
  clearTimer();
  const node = element.value;
  if (node) {
    node.pause();
    node.removeAttribute('src');
    node.load();
  }
  if (url) {
    URL.revokeObjectURL(url);
    url = undefined;
  }
}
function failed() {
  if (!url) return;
  release();
  emit('failed');
}
function ready() {
  const node = element.value;
  // HAVE_CURRENT_DATA or HAVE_FUTURE_DATA, never metadata alone.
  if (!url || !node || node.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  if (!waiting.value) return;
  waiting.value = false;
  clearTimer();
  emit('ready');
}
function enforceForeground() {
  if (!props.foreground && element.value && !element.value.paused) element.value.pause();
}
function onPlay() {
  enforceForeground();
  if (!props.foreground || !waiting.value) return;
  clearTimer();
  timer = window.setTimeout(() => {
    if (element.value?.paused) return;
    if (element.value && element.value.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) ready();
    else failed();
  }, 15_000);
}
watch(() => props.foreground, enforceForeground, { flush: 'sync' });
onMounted(() => {
  const node = element.value;
  if (!node) return;
  try {
    url = URL.createObjectURL(props.file.slice(0, props.file.size, props.mime));
    node.src = url;
    timer = window.setTimeout(() => {
      timer = undefined;
      // preload=metadata can legitimately leave buffered sample loading to
      // the user's Play action. Only bail if even metadata never arrived.
      if (node.readyState < HTMLMediaElement.HAVE_METADATA) failed();
    }, 15_000);
  } catch {
    release();
    emit('failed');
  }
});
onBeforeUnmount(release);
</script>

<template>
  <div class="media">
    <p v-if="waiting" class="note" role="status">{{ t('preview.mediaWaiting') }}</p>
    <video
      v-if="kind === 'video'"
      ref="element"
      preload="metadata"
      controls
      playsinline
      :aria-label="name"
      @loadeddata="ready"
      @canplay="ready"
      @play="onPlay"
      @error="failed"
    />
    <audio
      v-else
      ref="element"
      preload="metadata"
      controls
      :aria-label="name"
      @loadeddata="ready"
      @canplay="ready"
      @play="onPlay"
      @error="failed"
    />
  </div>
</template>

<style scoped>
.media {
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  align-items: center;
  gap: var(--space-2);
  height: 100%;
  min-height: 0;
  padding: var(--space-3);
}
.media video {
  display: block;
  width: 100%;
  max-height: 100%;
  min-height: 0;
  object-fit: contain;
}
.media audio {
  width: min(100%, 30rem);
}
.note {
  color: var(--text-secondary);
  font-size: var(--text-caption-size, 12px);
}
</style>

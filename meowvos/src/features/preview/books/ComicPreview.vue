<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue';
import type { FileEntry } from '@zip.js/zip.js';
import { inspectPreview } from '@/core/files/preview';
import { decodeBitmap } from '@/core/files/preview/bitmap';
import { defaultT as t } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { extractFile } from '../archive/archive';
import PreviewToolbar from '../shared/PreviewToolbar.vue';
import ImagePreview from '../media/ImagePreview.vue';

const props = defineProps<{ pages: FileEntry[]; foreground: boolean }>();
const emit = defineEmits<{ ready: [] }>();
const page = ref(0);
const bitmap = shallowRef<ImageBitmap>();
const error = ref('');
watch(
  page,
  async (index, _, cleanup) => {
    const controller = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(() => controller.abort(), 20000);
    let stale = false;
    cleanup(() => {
      stale = true;
      clearTimeout(timer);
      controller.abort();
      bitmap.value?.close();
      bitmap.value = undefined;
    });
    error.value = '';
    try {
      const file = await extractFile(props.pages[index], signal);
      const image = await inspectPreview(file, signal);
      if (image.kind !== 'image') throw new Error();
      const decoded = await decodeBitmap(file, image, signal);
      if (signal.aborted) {
        decoded.close();
        signal.throwIfAborted();
      }
      bitmap.value = decoded;
    } catch {
      if (!stale) error.value = t('preview.comicFailed');
    } finally {
      clearTimeout(timer);
    }
  },
  { immediate: true },
);
</script>
<template>
  <section class="comic">
    <PreviewToolbar>
      <button :disabled="page === 0" @click="page--">{{ t('preview.prevPage') }}</button>
      <select v-model="page" :aria-label="t('preview.comicPage')">
        <option v-for="(entry, i) in pages" :key="entry.filename" :value="i">
          {{ i + 1 }} / {{ pages.length }} · {{ entry.filename }}
        </option>
      </select>
      <button :disabled="page === pages.length - 1" @click="page++">
        {{ t('preview.nextPage') }}
      </button>
    </PreviewToolbar>
    <ImagePreview
      v-if="bitmap && !error"
      :key="page"
      :name="pages[page].filename"
      :bitmap="bitmap"
      :width="bitmap.width"
      :height="bitmap.height"
      :foreground="foreground"
      @ready="emit('ready')"
      @failed="error = t('preview.comicFailed')"
    />
    <AppContentState
      v-else
      :kind="error ? 'error' : 'loading'"
      :label="error || t('preview.loading')"
    />
  </section>
</template>
<style scoped>
.comic {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  overflow: hidden;
}
select {
  max-width: min(42cqi, 22em);
}
</style>

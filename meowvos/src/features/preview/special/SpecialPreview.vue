<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount, shallowRef, ref } from 'vue';
import type { LegacyFormat } from '@/domain/fileFormats';
import { defaultT as t } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import OfficePreview from '../office/OfficePreview.vue';
import type { OfficePart } from '../office/office';
import { runTask } from './specialTask';
import PreviewFallback from '../shared/PreviewFallback.vue';

const props = defineProps<{ file: File; formatId: LegacyFormat; foreground: boolean }>();
const emit = defineEmits<{ ready: [] }>();
const parts = shallowRef<OfficePart[]>();
const message = ref('');
const controller = new AbortController();
const book = props.formatId === 'mobi' || props.formatId === 'azw3';
onBeforeUnmount(() => controller.abort());
onMounted(async () => {
  try {
    const result = await runTask(
      { kind: 'document', file: props.file, format: props.formatId },
      controller.signal,
    );
    if (!result.length) throw new Error();
    if (controller.signal.aborted) return;
    parts.value = result;
    await nextTick();
    if (!controller.signal.aborted) emit('ready');
  } catch (error) {
    if (!controller.signal.aborted)
      message.value = t(
        error instanceof RangeError
          ? 'preview.limit'
          : props.formatId === 'sqlite'
            ? 'preview.databaseFailed'
            : book
              ? 'preview.bookFailed'
              : 'preview.legacyFailed',
      );
  }
});
</script>
<template>
  <OfficePreview
    v-if="parts"
    :parts="parts"
    :database="formatId === 'sqlite'"
    :hint="
      t(
        formatId === 'sqlite'
          ? 'preview.databaseHint'
          : book
            ? 'preview.kindleHint'
            : 'preview.legacyHint',
      )
    "
  />
  <PreviewFallback v-else-if="message" :file="file" :message="message" />
  <AppContentState v-else kind="loading" :label="t('preview.loading')" />
</template>

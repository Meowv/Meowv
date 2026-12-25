<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Page } from './pages';
import { render } from './render';
const props = defineProps<{ doc: PDFDocumentProxy; page: Page; num: number; large: boolean }>();
const root = ref<HTMLElement>(),
  visible = ref(false);
let observer: IntersectionObserver,
  version = 0;
onMounted(() => {
  observer = new IntersectionObserver(([entry]) => (visible.value = entry.isIntersecting));
  observer.observe(root.value!);
});
onBeforeUnmount(() => {
  observer.disconnect();
  version++;
});
watch(
  () => [visible.value, props.page, props.num, props.large],
  async () => {
    const id = ++version;
    if (!visible.value) {
      root.value?.replaceChildren();
      return;
    }
    try {
      const c = await render(props.doc, props.page, props.num, props.large ? 1100 : 240);
      if (id === version) root.value?.replaceChildren(c);
    } catch {
      if (id === version && root.value) root.value.textContent = '预览失败';
    }
  },
);
</script>
<template><span ref="root" class="paper" :class="{ large }" /></template>
<style scoped>
.paper {
  display: grid;
  place-items: center;
  height: 148px;
  width: 100%;
}
.large {
  height: auto;
  min-height: 240px;
}
.paper :deep(canvas) {
  max-height: 148px;
  box-shadow: 0 1px 5px #0002;
}
.large :deep(canvas) {
  max-height: none;
}
</style>

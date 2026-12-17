<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref, watch } from 'vue';
const root = ref<HTMLElement>(),
  width = ref(39),
  small = ref(false),
  preview = ref(false);
watch(root, (el, _, cleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([item]) => {
    if (item.contentRect.width) small.value = item.contentRect.width < 670;
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
function showSource(): void {
  preview.value = false;
}
defineExpose({ showSource });

function resize(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (ev) => {
    const box = root.value!.getBoundingClientRect();
    width.value = Math.min(72, Math.max(25, ((ev.clientX - box.left) * 100) / box.width));
  };
  el.onlostpointercapture = () => (el.onpointermove = null);
}
</script>
<template>
  <div v-if="small" class="doc-tools">
    <button :aria-pressed="!preview" @click="preview = false">
      {{ defaultT('documents.source') }}</button><button
      :aria-pressed="preview"
      @click="preview = true"
    >
      {{ defaultT('documents.canvas') }}
    </button>
  </div>
  <div ref="root" class="panes">
    <div
      v-show="!small || !preview"
      class="source"
      :style="{ width: small ? '100%' : width + '%' }"
    >
      <slot name="source" />
    </div>
    <div v-show="!small" class="divider" @pointerdown="resize" />
    <div v-show="!small || preview" class="preview"><slot /></div>
  </div>
</template>
<style scoped>
.panes {
  display: flex;
  flex: 1;
  min-height: 0;
}
.preview,
.source {
  min-width: 0;
  overflow: hidden;
  position: relative;
}
.preview {
  flex: 1;
}
.divider {
  width: 5px;
  cursor: col-resize;
  touch-action: none;
  background: var(--meowv-os-divider);
}
.divider:hover {
  background: var(--meowv-os-accent);
}
</style>

<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref, watch } from 'vue';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import EditorSeparator from './EditorSeparator.vue';

type Pane = 'first' | 'split' | 'second';
const props = defineProps<{ hideTabs?: boolean; preference?: string }>();
const model = defineModel<Pane>('mode', { default: 'split' });
const root = ref<HTMLElement>(),
  width = useLocalPreference(
    (props.preference ?? 'editor') + '-split',
    39,
    (v) => typeof v === 'number' && v >= 25 && v <= 72,
  ),
  compact = ref(false),
  compactMode = ref<'first' | 'second'>('first');
const mode = computed(() => (compact.value ? compactMode.value : model.value));
watch(model, (pane) => {
  if (compact.value && pane !== 'split') compactMode.value = pane;
});
watch(root, (el, _, cleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([item]) => {
    if (!item.contentRect.width) return;
    const next = item.contentRect.width < 670;
    if (next && !compact.value) compactMode.value = model.value === 'second' ? 'second' : 'first';
    compact.value = next;
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
function setMode(pane: Pane): void {
  if (compact.value) compactMode.value = pane === 'second' ? 'second' : 'first';
  else model.value = pane;
}
function showSource(): void {
  if (mode.value === 'second') setMode('first');
}
defineExpose({ showSource, setMode, mode, compact });
</script>

<template>
  <div
    v-if="compact && !hideTabs"
    class="doc-tools pane-tabs"
    role="group"
    :aria-label="defaultT('documents.view')"
  >
    <button
      class="meowv-os-control-glow"
      :aria-pressed="mode === 'first'"
      @click="setMode('first')"
    >
      {{ defaultT('documents.source') }}
    </button>
    <button
      class="meowv-os-control-glow"
      :aria-pressed="mode === 'second'"
      @click="setMode('second')"
    >
      {{ defaultT('documents.canvas') }}
    </button>
  </div>
  <div ref="root" class="panes">
    <div
      v-show="mode !== 'second'"
      class="source"
      :style="{ width: mode === 'split' ? width + '%' : '100%' }"
    >
      <slot name="source" />
    </div>
    <EditorSeparator v-if="mode === 'split'" v-model="width" />
    <div v-show="mode !== 'first'" class="preview"><slot /></div>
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
.pane-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 12px;
  min-height: 36px;
}
.pane-tabs button {
  min-height: var(--control-size-compact);
  border-radius: var(--radius-control-compact);
  padding: 0 8px;
  font-size: var(--text-control-size);
}
.pane-tabs button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
  font-weight: 600;
}
@media (any-pointer: coarse) {
  .pane-tabs button {
    min-height: var(--control-size-touch);
  }
}
</style>

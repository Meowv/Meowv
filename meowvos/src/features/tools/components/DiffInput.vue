<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref } from 'vue';
import type { DiffRow } from '../modules/text-json-diff/diff';
const model = defineModel<string>({ required: true });
const props = defineProps<{ side: 'left' | 'right'; rows: DiffRow[]; current: number }>();
const box = ref<HTMLTextAreaElement>(),
  marks = ref<HTMLElement>();
const changes = computed(() =>
  props.rows.flatMap((r, i) => {
    const line = props.side === 'left' ? r.leftLine : r.rightLine;
    if (!line || r.type === 'equal') return [];
    return [{ i, line, spans: props.side === 'left' ? r.leftSpans : r.rightSpans }];
  }),
);
function sync() {
  if (marks.value && box.value)
    marks.value.style.transform =
      'translate(' + -box.value.scrollLeft + 'px,' + -box.value.scrollTop + 'px)';
}
function reveal(line: number) {
  if (box.value) box.value.scrollTop = Math.max(0, line * 21 - box.value.clientHeight / 2);
}
defineExpose({ reveal });
</script>
<template>
  <div class="diff-input" :class="side">
    <div ref="marks" aria-hidden="true" class="marks">
      <div
        v-for="r in changes"
        :key="r.i"
        :class="{ current: r.i === current }"
        :style="{ top: (r.line - 1) * 21 + 12 + 'px' }"
      >
        <span v-for="(s, i) in r.spans" :key="i" :class="{ mark: s.changed }">{{ s.text }}</span>
      </div>
    </div>
    <textarea
      ref="box"
      v-model="model"
      :placeholder="
        side === 'left'
          ? defaultT('tools.text-json-diff.originalLabel')
          : defaultT('tools.modifiedContent')
      "
      :aria-label="
        side === 'left'
          ? defaultT('tools.leftComparisonText')
          : defaultT('tools.rightComparisonText')
      "
      wrap="off"
      spellcheck="false"
      @scroll="sync"
    />
  </div>
</template>
<style scoped>
.diff-input {
  position: relative;
  overflow: hidden;
  background: var(--surface);
  border-radius: var(--radius-card);
  border: 1px solid var(--meowv-os-divider);
  --tone: #d94e52;
}
.right {
  --tone: #22aa72;
}
.marks,
textarea {
  font:
    13px/21px ui-monospace,
    Menlo,
    monospace;
  position: absolute;
  inset: 0;
  white-space: pre;
  tab-size: 2;
}
.marks {
  pointer-events: none;
  color: transparent;
  user-select: none;
}
.marks > div {
  position: absolute;
  min-width: 100%;
  width: max-content;
  padding: 0 12px;
  height: 21px;
  background: color-mix(in srgb, var(--tone) 14%, transparent);
}
.mark {
  background: color-mix(in srgb, var(--tone) 28%, transparent);
}
.current {
  box-shadow: inset 3px 0 var(--tone);
}
.diff-input textarea {
  resize: none;
  overflow: auto;
  background: transparent;
  width: 100%;
  height: 100%;
  padding: 12px;
  border: 0;
  overflow-wrap: normal;
}
</style>

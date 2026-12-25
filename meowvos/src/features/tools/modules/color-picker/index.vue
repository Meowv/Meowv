<script setup lang="ts">
import { colors } from '../../shared/colors';
import { useCopy } from '../../shared/useCopy';
defineOptions({ inheritAttrs: false });

const props = defineProps<{ draft: Record<string, string> }>();

const d = props.draft;
d.color ??= '#3479dc';
d.alpha ??= '1';
const { copy, status, fallback } = useCopy();
</script>
<template>
  <div class="bar">
    <input v-model="d.color" type="color" aria-label="颜色" /><input
      v-model="d.color"
      aria-label="HEX"
      maxlength="7"
    /><label
      >透明度<input v-model="d.alpha" type="range" min="0" max="1" step="0.01" />{{
        d.alpha
      }}</label
    >
  </div>
  <div
    style="min-height: 65px; flex: 1; border-radius: 12px"
    :style="{ background: colors(d.color, +d.alpha)[1] }"
  />
  <button v-for="c in colors(d.color, +d.alpha)" :key="c" title="复制" @click="copy(c)">
    {{ c }}
  </button>
  <small v-if="status" role="status">{{ status }}</small><input
    v-if="fallback"
    readonly
    :value="fallback"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

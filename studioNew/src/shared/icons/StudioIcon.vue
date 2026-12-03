<script setup lang="ts">
import { computed } from 'vue';
import type { IconName } from './types';
import { GLYPHS, FILLED } from './glyphs';
import IconTile from './IconTile.vue';
import GearGlyph from './GearGlyph.vue';

/**
 * 内置图标唯一入口。
 *
 * - `variant="tile"`：拟物磁贴，用于应用、Widget、探索分类、空态等「图标位」。
 * - `variant="line"`：只画 glyph，颜色继承 `currentColor`，用于按钮内的功能符号
 *   （勾选、加号、退格、箭头）。这类图标尺寸小、语义是控件而非应用，套磁贴会破坏可读性。
 */
const props = withDefaults(
  defineProps<{
    name: IconName;
    size?: number | string;
    variant?: 'tile' | 'line';
    strokeWidth?: number;
    title?: string;
  }>(),
  { size: 20, variant: 'tile', strokeWidth: 1.9 },
);

const glyph = computed(() => GLYPHS[props.name]);
const isFilled = computed(() => FILLED.has(props.name));
const isLine = computed(() => props.variant === 'line');
</script>

<template>
  <IconTile v-if="!isLine" :name="name" :size="size" />
  <svg
    v-else
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    class="studio-icon-line"
    role="img"
    :aria-label="title"
    :aria-hidden="title ? undefined : 'true'"
    focusable="false"
  >
    <GearGlyph v-if="name === 'gear'" />
    <g
      v-else
      :fill="isFilled ? 'currentColor' : 'none'"
      :stroke="isFilled ? 'none' : 'currentColor'"
      :stroke-width="strokeWidth"
      stroke-linecap="round"
      stroke-linejoin="round"
      v-html="glyph"
    />
  </svg>
</template>

<style scoped>
.studio-icon-line {
  display: block;
  flex-shrink: 0;
  filter: drop-shadow(0 0.5px 0.6px rgb(15 23 42 / 28%));
}
</style>

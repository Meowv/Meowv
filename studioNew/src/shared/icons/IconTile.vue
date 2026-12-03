<script setup lang="ts">
import { computed, useId } from 'vue';
import type { IconName } from './types';
import { GLYPHS, FILLED } from './glyphs';
import { tintOf } from './palette';
import GearGlyph from './GearGlyph.vue';

/**
 * 拟物磁贴：48×48 圆角方块 + 三段渐变 + 顶部镜面高光 + 底部内阴影 + 内描边，
 * 中间是 24×24 的 glyph（自带投影，模拟浮雕）。
 *
 * 参考基准是 macOS「系统设置」图标：上方受光、下方收暗、边缘一圈细高光、
 * 主体有轻微外投影。所有内置图标共用这一层，保证质感一致。
 */
const props = withDefaults(
  defineProps<{ name: IconName; size?: number | string; radius?: number }>(),
  { size: 48, radius: 11 },
);

const uid = useId();
const tint = computed(() => tintOf(props.name));
const ink = computed(() => tint.value.ink ?? '#ffffff');
const glyph = computed(() => GLYPHS[props.name]);
const isFilled = computed(() => FILLED.has(props.name));
/** glyph 占磁贴约 61%；齿轮本体更满，单独放大到接近 macOS 图标的主体比例。 */
const glyphScale = computed(() => (props.name === 'gear' ? 1.42 : 1.22));
const glyphOffset = computed(() => (48 - 24 * glyphScale.value) / 2);
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 48 48"
    class="studio-icon-tile"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <linearGradient :id="`tile-body-${uid}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="tint.top" />
        <stop offset="46%" :stop-color="tint.mid" />
        <stop offset="100%" :stop-color="tint.bottom" />
      </linearGradient>
      <linearGradient :id="`tile-gloss-${uid}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity=".38" />
        <stop offset="55%" stop-color="#ffffff" stop-opacity=".1" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <radialGradient :id="`tile-spec-${uid}`" cx="50%" cy="0%" r="78%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity=".55" />
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="`tile-shade-${uid}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0b1220" stop-opacity="0" />
        <stop offset="100%" stop-color="#0b1220" stop-opacity=".22" />
      </linearGradient>
      <clipPath :id="`tile-clip-${uid}`">
        <rect x="2" y="2" width="44" height="44" :rx="radius" />
      </clipPath>
      <filter :id="`tile-glyph-shadow-${uid}`" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow
          dx="0"
          dy="1.1"
          stdDeviation="0.75"
          flood-color="#0b1220"
          flood-opacity=".5"
        />
      </filter>
    </defs>

    <!-- 底板 -->
    <rect x="2" y="2" width="44" height="44" :rx="radius" :fill="`url(#tile-body-${uid})`" />

    <g :clip-path="`url(#tile-clip-${uid})`">
      <!-- 上半镜面光泽 -->
      <rect x="2" y="2" width="44" height="24" :fill="`url(#tile-gloss-${uid})`" />
      <!-- 顶部高光团 -->
      <ellipse cx="24" cy="7.5" rx="17" ry="7" :fill="`url(#tile-spec-${uid})`" />
      <!-- 底部内阴影 -->
      <rect x="2" y="26" width="44" height="20" :fill="`url(#tile-shade-${uid})`" />
    </g>

    <!-- 内描边：上亮下暗，模拟倒角 -->
    <rect
      x="2.6"
      y="2.6"
      width="42.8"
      height="42.8"
      :rx="radius - 0.6"
      fill="none"
      stroke="#ffffff"
      stroke-opacity=".46"
      stroke-width="1.1"
    />
    <path
      d="M5.2 43.4c.4 1 1.3 1.6 2.4 1.6h32.8c1.1 0 2-.6 2.4-1.6"
      fill="none"
      stroke="#0b1220"
      stroke-opacity=".1"
      stroke-width="1"
    />

    <!-- 主体 glyph -->
    <g
      :transform="`translate(${glyphOffset} ${glyphOffset}) scale(${glyphScale})`"
      :filter="`url(#tile-glyph-shadow-${uid})`"
    >
      <GearGlyph v-if="name === 'gear'" />
      <g
        v-else
        :fill="isFilled ? ink : 'none'"
        :stroke="isFilled ? 'none' : ink"
        stroke-width="1.85"
        stroke-linecap="round"
        stroke-linejoin="round"
        v-html="glyph"
      />
    </g>
  </svg>
</template>

<style scoped>
.studio-icon-tile {
  display: block;
  flex-shrink: 0;
  filter: drop-shadow(0 1.5px 2.5px rgb(15 23 42 / 26%));
}
</style>

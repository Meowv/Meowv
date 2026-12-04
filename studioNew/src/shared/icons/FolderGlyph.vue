<script setup lang="ts">
import { computed } from 'vue';

/**
 * 空文件夹图标：沿用 folder.svg 的双片层次，改由主题色驱动。
 * 仅用于没有子项可展示封面的文件夹；内联 SVG 使 CSS 变量能穿透到每个色阶。
 */
const props = withDefaults(defineProps<{ size?: number | string }>(), { size: 40 });
const sizeCss = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size));
// 渐变 id 需跨实例唯一：useId 在独立挂载场景下可能重复，改用每实例随机后缀。
const uid = Math.random().toString(36).slice(2, 10);
const backId = `folder-back-${uid}`;
const frontId = `folder-front-${uid}`;
</script>

<template>
  <svg
    :width="sizeCss"
    :height="sizeCss"
    viewBox="0 0 128 128"
    class="folder-glyph"
    aria-hidden="true"
    data-folder-glyph
    focusable="false"
  >
    <defs>
      <linearGradient :id="backId" x2=".32" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="color-mix(in srgb, var(--accent) 78%, white)" />
        <stop offset="1" stop-color="var(--accent)" />
      </linearGradient>
      <linearGradient :id="frontId" x2=".32" y2="1" gradientUnits="objectBoundingBox">
        <stop stop-color="color-mix(in srgb, var(--accent) 58%, white)" />
        <stop offset="1" stop-color="color-mix(in srgb, var(--accent) 88%, black)" />
      </linearGradient>
    </defs>
    <ellipse cx="64" cy="110" rx="43" ry="4" fill="#101827" opacity=".23" />
    <path
      d="M12 38q0-9 10-9h28l10 9h46q10 0 10 10v50q0 10-10 10H22q-10 0-10-10Z"
      :fill="`url(#${backId})`"
      stroke="color-mix(in srgb, var(--accent) 70%, black)"
    />
    <rect
      x="19"
      y="42"
      width="90"
      height="54"
      rx="5"
      fill="color-mix(in srgb, var(--accent) 10%, white)"
    />
    <rect
      x="10"
      y="48"
      width="108"
      height="61"
      rx="10"
      :fill="`url(#${frontId})`"
      stroke="color-mix(in srgb, var(--accent) 80%, black)"
    />
    <path
      d="M21 51h86"
      stroke="color-mix(in srgb, var(--accent) 45%, white)"
      opacity=".7"
      stroke-linecap="round"
    />
  </svg>
</template>

<style scoped>
.folder-glyph {
  display: block;
  flex: none;
}
</style>

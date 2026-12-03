<script setup lang="ts">
/**
 * 齿轮 glyph，参照 macOS「系统设置」图标的金属齿轮：
 * 20 齿 + 环带 + 三辐条 + 中心孔，并用一层偏移的暗色底模拟齿的厚度侧面。
 * 坐标系固定 24×24，由 `IconTile.vue` 负责缩放与磁贴背景。
 */
import { useId } from 'vue';

const TEETH = Array.from({ length: 20 }, (_, index) => index * 18);
const SPOKES = [0, 120, 240];
/** 同一页面可能同时渲染多个齿轮，渐变 id 必须唯一。 */
const uid = useId();
const faceFill = `url(#gear-face-${uid})`;
const sideFill = `url(#gear-side-${uid})`;
</script>

<template>
  <defs>
    <radialGradient :id="`gear-face-${uid}`" cx="34%" cy="24%" r="84%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="42%" stop-color="#f4f5f8" />
      <stop offset="76%" stop-color="#dadee5" />
      <stop offset="100%" stop-color="#bcc1c9" />
    </radialGradient>
    <linearGradient :id="`gear-side-${uid}`" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9aa0a8" />
      <stop offset="100%" stop-color="#767c85" />
    </linearGradient>
  </defs>

  <!-- 厚度侧面：整体下移，制造齿与环带的实体感 -->
  <g transform="translate(0 1)" :fill="sideFill" stroke="none">
    <rect
      v-for="angle in TEETH"
      :key="`s-${angle}`"
      x="11.2"
      y="1.6"
      width="1.6"
      height="2.9"
      rx="0.75"
      :transform="`rotate(${angle} 12 12)`"
    />
    <circle cx="12" cy="12" r="7.2" fill="none" :stroke="sideFill" stroke-width="3.1" />
    <rect
      v-for="angle in SPOKES"
      :key="`ss-${angle}`"
      x="10.65"
      y="4.3"
      width="2.7"
      height="7.7"
      rx="1.35"
      :transform="`rotate(${angle} 12 12)`"
    />
    <circle cx="12" cy="12" r="1.7" fill="#767c85" />
  </g>

  <!-- 正面 -->
  <g :fill="faceFill" stroke="none">
    <rect
      v-for="angle in TEETH"
      :key="`t-${angle}`"
      x="11.2"
      y="1.6"
      width="1.6"
      height="2.9"
      rx="0.75"
      :transform="`rotate(${angle} 12 12)`"
    />
    <circle cx="12" cy="12" r="7.2" fill="none" :stroke="faceFill" stroke-width="3.1" />
    <rect
      v-for="angle in SPOKES"
      :key="`sp-${angle}`"
      x="10.65"
      y="4.3"
      width="2.7"
      height="7.7"
      rx="1.35"
      :transform="`rotate(${angle} 12 12)`"
    />
  </g>

  <!-- 环带顶部高光与内圈暗线 -->
  <circle
    cx="12"
    cy="12"
    r="7.2"
    fill="none"
    stroke="#ffffff"
    stroke-opacity=".9"
    stroke-width=".8"
    stroke-dasharray="9 38"
    stroke-dashoffset="4"
    transform="rotate(-118 12 12)"
  />
  <circle
    cx="12"
    cy="12"
    r="5.75"
    fill="none"
    stroke="#a9aeb6"
    stroke-opacity=".5"
    stroke-width=".4"
  />

  <!-- 中心孔：先露底再压内阴影 -->
  <circle cx="12" cy="12" r="1.7" fill="#878d95" />
  <circle cx="12" cy="12" r="1.7" fill="none" stroke="#666c74" stroke-width=".45" />
  <path
    d="M10.5 11.2a1.75 1.75 0 0 0 3.1 1.1"
    fill="none"
    stroke="#585e66"
    stroke-opacity=".6"
    stroke-width=".4"
  />
</template>

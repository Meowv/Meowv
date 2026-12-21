<script setup lang="ts">
import { computed, useId } from 'vue';
const props = defineProps<{ tags: string[]; verse: string }>();
const id = useId();
const mood = computed(() => {
  const key = props.tags.join('') + props.verse;
  if (/雪|冬|梅/.test(key)) return 'snow';
  if (/雨|雾/.test(key)) return 'rain';
  if (/月|夜|晚上/.test(key)) return 'moon';
  if (/春|花|柳/.test(key)) return 'spring';
  if (/夏|荷|莲/.test(key)) return 'summer';
  if (/秋|枫|风/.test(key)) return 'autumn';
  return 'mountain';
});
</script>

<template>
  <svg
    aria-hidden="true"
    :class="mood"
    viewBox="0 0 310 180"
    preserveAspectRatio="xMaxYMid meet"
    fill="currentColor"
  >
    <defs>
      <linearGradient :id="id" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="currentColor" stop-opacity=".78" />
        <stop offset="1" stop-color="currentColor" stop-opacity=".03" />
      </linearGradient>
    </defs>
    <circle cx="223" cy="44" :r="mood === 'moon' ? 21 : 14" class="sun" />
    <g :fill="'url(#' + id + ')'">
      <path
        opacity=".36"
        d="M0 135Q49 85 78 111Q94 104 110 89T134 76Q143 82 160 54L168 48 171 50 177 44Q184 44 191 60L204 68 213 77Q223 78 242 63L252 60 259 70 278 47 283 49 296 36 310 51V150H0Z"
      />
      <path
        opacity=".64"
        d="M0 143Q58 142 90 120T121 114L130 110Q147 91 154 97L168 88 173 90Q178 95 186 86L199 74 205 75 212 70Q217 70 224 86L236 92 248 87Q268 72 279 82L310 84V138Z"
      />
      <path
        d="M159 136Q184 130 203 118L210 119Q223 118 232 106L242 101 246 92 254 90 259 81 263 82 269 71 274 72 281 63Q291 46 295 55L301 42 310 32V141Z"
      />
      <path
        d="M172 181Q213 172 223 160L231 161 243 158 249 149Q263 152 270 141L275 144 285 134 292 135 310 116V181Z"
      />
    </g>
    <g opacity=".45" fill="none" stroke="currentColor" stroke-width=".65">
      <path
        d="M307 53q-8 22-26 29m23-21-9 12-17 13m8-17-14 18-11 5m12-13-13 12-10 4-9 14m-31-31-8 12-15 8m19-18-8 10-16 6m-8-41-16 19-14 5"
      />
      <path d="M228 163q21 0 30-7l17-5 12-8m-24 11 16-3 23-15m-72-23 11-7 3-7" />
    </g>
    <g opacity=".84">
      <path
        v-for="(tree, i) in [
          [249, 150, 0.65],
          [255, 151, 1],
          [264, 149, 0.8],
          [269, 144, 1.45],
          [276, 145, 0.94],
          [286, 136, 1.3],
          [298, 132, 1.9],
          [306, 132, 1.55],
        ]"
        :key="i"
        :transform="'translate(' + tree[0] + ' ' + tree[1] + ') scale(' + tree[2] + ')'"
        d="M0 0L-.6-7-7-5-2-8-5-8-1-11-4-10 0-17 2-13 1-13 4-10 1-11 6-7 2-7 7-5 1-6 1 0Z"
      />
    </g>
    <g fill="none" stroke="currentColor" stroke-linecap="round">
      <path opacity=".46" d="M76 145h87m-27 5h67m-54 6h29m-76 7h49m48-22h32" />
      <path d="M134 55q5 0 7 4 1-4 6-5m9-15q4 0 6 3 1-3 5-4m-45 30q3 0 5 2 1-2 4-3" />
      <path
        v-if="mood === 'rain'"
        opacity=".34"
        d="M150 0l-27 85m52-69-22 69m53-67-29 97m62-91-24 82m55-94-30 92m57-79-24 76"
      />
    </g>
    <g v-if="['spring', 'autumn', 'snow'].includes(mood)">
      <path d="M310 3Q284 27 253 21L221 32 252 24 269 26 253 39 276 25Q291 26 310 11Z" />
      <g class="petal">
        <circle
          v-for="(point, i) in [
            [235, 29],
            [241, 23],
            [248, 20],
            [269, 28],
            [260, 35],
            [278, 19],
            [290, 16],
            [295, 24],
            [305, 10],
            [225, 39],
            [251, 49],
            [284, 39],
          ]"
          :key="i"
          :cx="point[0]"
          :cy="point[1]"
          :r="2 + (i % 3)"
        />
      </g>
    </g>
    <g v-if="mood === 'summer'">
      <ellipse cx="204" cy="150" rx="17" ry="4" opacity=".55" />
      <ellipse cx="169" cy="158" rx="11" ry="3" opacity=".4" />
      <path d="M195 148l-3-18" stroke="currentColor" />
      <path fill="#cd7275" d="M192 135q-9-3-9-10l6 4 3-9 4 9 5-5q-1 9-9 11" />
    </g>
    <path d="M145 139h27l-7 3h-14zm9-2 5-13 3 13z" opacity=".8" />
  </svg>
</template>
<style scoped>
svg {
  color: light-dark(#386057, #aacac6);
  mask-image: linear-gradient(90deg, transparent 18%, #000 78%);
  pointer-events: none;
}
.sun,
.petal {
  fill: #be5340;
  opacity: 0.72;
}
.moon .sun,
.snow .petal {
  fill: #fff7d7;
  opacity: 0.94;
}
.spring .petal {
  fill: #e2919e;
}
.autumn {
  color: light-dark(#8a5c3a, #c8a889);
}
.rain .sun {
  opacity: 0;
}
</style>

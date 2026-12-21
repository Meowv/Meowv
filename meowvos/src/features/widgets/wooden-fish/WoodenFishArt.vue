<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue';

const id = 'fish-' + useId();
const paint = (name: string) => 'url(#' + id + '-' + name + ')';
const body = ref<SVGGElement>();
const mallet = ref<SVGGElement>();
const shadow = ref<SVGEllipseElement>();
let motion: Animation[] = [];
const outline =
  'M35 112C33 77 61 53 102 51C146 48 181 71 183 106C186 136 158 155 114 156C69 158 37 144 35 112Z';
function strike() {
  motion.forEach((a) => a.cancel());
  if (
    !body.value?.animate ||
    !mallet.value ||
    !shadow.value ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
    return;
  const timing = { duration: 180, easing: 'linear' };
  motion = [
    mallet.value.animate(
      [
        { transform: 'rotate(4deg)' },
        { transform: 'rotate(-12deg)', offset: 0.195 },
        { transform: 'rotate(3deg)', offset: 0.64 },
        { transform: 'rotate(0deg)' },
      ],
      timing,
    ),
    body.value.animate(
      [
        { transform: 'none', offset: 0.19 },
        { transform: 'scale(1.015,0.96)', offset: 0.33 },
        { transform: 'scale(.996,1.012)', offset: 0.7 },
        { transform: 'none' },
      ],
      timing,
    ),
    shadow.value.animate(
      [{ opacity: 0.24 }, { opacity: 0.42, offset: 0.32 }, { opacity: 0.24 }],
      timing,
    ),
  ];
}
defineExpose({ strike });
onBeforeUnmount(() => motion.forEach((a) => a.cancel()));
</script>

<template>
  <svg class="wooden-fish-art" viewBox="0 0 220 172" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient :id="id + '-shell'" cx=".35" cy=".22" r=".78">
        <stop stop-color="#ffc982" />
        <stop offset=".29" stop-color="#e99c54" />
        <stop offset=".6" stop-color="#bd6129" />
        <stop offset=".84" stop-color="#8b3918" />
        <stop offset="1" stop-color="#51210f" />
      </radialGradient>
      <linearGradient :id="id + '-foot'" x2="0" y2="1">
        <stop stop-color="#64260f" />
        <stop offset=".48" stop-color="#9c4819" />
        <stop offset="1" stop-color="#481905" />
      </linearGradient>
      <linearGradient :id="id + '-cut'" x1="0" y1="0" x2="0.18" y2="1">
        <stop stop-color="#1c0c07" />
        <stop offset=".67" stop-color="#431708" />
        <stop offset="1" stop-color="#773311" />
      </linearGradient>
      <linearGradient :id="id + '-stick'" x2="0" y2="1">
        <stop stop-color="#9e501f" />
        <stop offset=".25" stop-color="#ffcd86" />
        <stop offset=".52" stop-color="#d78539" />
        <stop offset=".84" stop-color="#8b3d14" />
        <stop offset="1" stop-color="#63260c" />
      </linearGradient>
      <radialGradient :id="id + '-head'" cx=".31" cy=".23" r=".81">
        <stop stop-color="#ffdc9b" />
        <stop offset=".36" stop-color="#eca359" />
        <stop offset=".78" stop-color="#b75920" />
        <stop offset="1" stop-color="#682b0c" />
      </radialGradient>
      <radialGradient :id="id + '-shade'">
        <stop stop-color="#2c1004" stop-opacity=".84" />
        <stop offset="1" stop-color="#2c1004" stop-opacity="0" />
      </radialGradient>
      <clipPath :id="id + '-clip'"><path :d="outline" /></clipPath>
    </defs>
    <ellipse cx="111" cy="154" rx="91" ry="17" :fill="paint('shade')" opacity=".56" />
    <ellipse ref="shadow" cx="108" cy="154" rx="64" ry="9" :fill="paint('shade')" opacity=".24" />
    <g ref="body" class="shell">
      <path d="M62 136v10c1 17 93 19 95-2v-11" :fill="paint('foot')" />
      <path :d="outline" :fill="paint('shell')" stroke="#7c370f" stroke-width="1.2" />
      <g :clip-path="paint('clip')" fill="none" stroke-linecap="round">
        <g v-for="n in 14" :key="n" :transform="'translate(0 ' + (n * 6 - 19) + ')'">
          <path
            :d="'M18 57 Q58 ' + (36 + n * 3) + ' 95 49 T201 33'"
            stroke="#652107"
            :opacity="0.08 + (n % 4) * 0.035"
            :stroke-width="0.65 + (n % 3) * 0.5"
          />
          <path
            :d="'M24 59 Q60 ' + (38 + n * 3) + ' 95 51 T201 35'"
            stroke="#ffdd98"
            opacity=".17"
            stroke-width=".85"
          />
        </g>
        <path
          d="M35 91C62 58 85 68 101 68Q147 70 172 57M35 97C57 75 74 70 102 72Q145 73 159 62M34 116C52 133 82 139 118 135Q163 134 184 112M42 129C68 148 117 153 157 136"
          stroke="#743213"
          opacity=".24"
          stroke-width="1.2"
        />
        <path
          d="M42 85C75 44 119 55 146 59M40 113C41 141 105 165 165 137"
          stroke="#ffd895"
          opacity=".44"
          stroke-width="2.2"
        />
        <ellipse cx="134" cy="60" rx="31" ry="9" :fill="paint('shade')" opacity=".42" />
        <path
          d="M72 83Q84 84 91 94C120 95 160 93 186 83L188 100C148 112 111 110 90 108Q85 121 68 118C47 114 49 85 72 83Z"
          stroke="#f8b265"
          stroke-width="3.2"
          opacity=".68"
          transform="translate(0 1)"
        />
        <path
          d="M72 83Q84 84 91 94C120 95 160 93 186 83L188 100C148 112 111 110 90 108Q85 121 68 118C47 114 49 85 72 83Z"
          :fill="paint('cut')"
          stroke="#7f3716"
          stroke-width="1.4"
        />
        <path
          d="M59 105C56 87 79 78 89 97Q150 100 184 87"
          stroke="#160904"
          opacity=".63"
          stroke-width="3.4"
        />
        <path
          d="M95 111Q146 114 182 103M61 117Q77 127 90 114"
          stroke="#ffcc84"
          opacity=".53"
          stroke-width="1.4"
        />
        <path
          d="M55 99C58 78 79 78 89 89M60 81Q73 72 89 82M109 119Q155 121 179 109"
          stroke="#8e461b"
          opacity=".45"
        />
      </g>
    </g>
    <g ref="mallet" class="mallet">
      <g transform="translate(124 23) rotate(-12)">
        <path
          d="M6 -4Q41 -4 73 -6C83 -7 83 7 73 6L6 4Z"
          :fill="paint('stick')"
          stroke="#854319"
          stroke-width=".8"
        />
        <path d="M14 -2L71 -4M19 1L72 2" stroke="#924412" opacity=".55" fill="none" />
        <path
          d="M19 -4v8m3-8v8m44-9v10m3-10v10"
          stroke="#572709"
          opacity=".74"
          stroke-width="1.6"
        />
        <circle r="15.5" :fill="paint('head')" stroke="#8e4317" stroke-width="1" />
        <path
          d="M-14 -4Q-5 2 13 -5M-15 0Q-3 7 15 -1M-13 6Q-2 11 14 3"
          stroke="#8b3a0b"
          opacity=".32"
          fill="none"
        />
        <path
          d="M-12 -7Q-8 -14 1 -13"
          stroke="#ffe8ae"
          stroke-width="1.7"
          opacity=".75"
          fill="none"
          stroke-linecap="round"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.wooden-fish-art {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  filter: drop-shadow(0 1px 1px light-dark(#74300035, #ffdc9a6b));
}
.shell {
  transform-origin: 109px 155px;
}
.mallet {
  transform-origin: 196px 8px;
}
@media (prefers-reduced-motion: no-preference) {
  button:active .mallet {
    transform: rotate(4deg);
  }
}
</style>

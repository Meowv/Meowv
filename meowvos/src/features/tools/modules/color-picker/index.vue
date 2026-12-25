<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { formatColorFormats, hex, hexWithAlpha, hslToRgb, parseColor } from '../../shared/colors';
import { useCopy } from '../../shared/useCopy';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;

const initial = parseColor(d.color || '') ?? { r: 52, g: 121, b: 220, a: 1 };
if (d.alpha !== undefined) initial.a = Math.min(1, Math.max(0, Number(d.alpha) || 0));
const state = reactive(initial);
d.color = hex(state.r, state.g, state.b);
d.alpha ??= String(state.a);

const PRESETS = [
  '#3479dc',
  '#d65945',
  '#199b70',
  '#8f3089',
  '#e5a300',
  '#111827',
  '#ffffff',
  '#64748b',
  '#f97316',
  '#06b6d4',
];

const editing = ref(''),
  buffers = reactive<Record<string, string>>({}),
  invalid = reactive<Record<string, boolean>>({});
const alphaDraft = ref(String(Math.round(state.a * 100)));

watch(
  () => state.a,
  (a) => (alphaDraft.value = String(Math.round(a * 100))),
);

const formats = computed(() => formatColorFormats(state.r, state.g, state.b, state.a));

function shown(label: string, value: string) {
  return editing.value === label ? (buffers[label] ?? '') : value;
}
function updateFromRgba(r: number, g: number, b: number, a = state.a) {
  state.r = r;
  state.g = g;
  state.b = b;
  state.a = Math.round(a * 100) / 100;
  persist();
}
function persist() {
  d.color = hex(state.r, state.g, state.b);
  d.alpha = String(state.a);
  emit('dirty', true);
}
function remember() {
  const current = hexWithAlpha(state.r, state.g, state.b, state.a);
  const list = (d.recent || '')
    .split(',')
    .filter(Boolean)
    .filter((c) => c !== current);
  d.recent = [current, ...list].slice(0, 10).join(',');
}

function parseBuffer(label: string, raw: string) {
  const text = raw.trim();
  if (!text) return null;
  if (/^(#|rgb|hsl)/i.test(text)) return parseColor(text);
  const nums = text.match(/[-+]?\d*\.?\d+/g)?.map(Number) ?? [];
  if (label === 'HEX')
    return parseColor(/^[\da-f]{6}([\da-f]{2})?$/i.test(text) ? '#' + text : text);
  if (label === 'RGB' || label === 'RGBA') {
    return parseColor(label === 'RGB' ? `rgb(${text})` : `rgba(${text})`);
  }
  if (label === 'HSL' || label === 'HSLA') {
    return parseColor(label === 'HSL' ? `hsl(${text})` : `hsla(${text})`);
  }
  if (label === 'HSV' && (nums.length === 3 || nums.length === 4)) {
    const [h, s, v] = nums as [number, number, number];
    if (s > 100 || s < 0 || v > 100 || v < 0) return null;
    const c = (v / 100) * (s / 100),
      x = c * (1 - Math.abs((((h % 360) / 60) % 2) - 1)),
      m = v / 100 - c / 2;
    const seg = Math.floor((((h % 360) + 360) % 360) / 60) % 6;
    const pair = [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x],
    ][seg]!;
    const a = nums[3] !== undefined ? nums[3] / 100 : state.a;
    if (a < 0 || a > 1) return null;
    return {
      r: Math.round((pair[0]! + m) * 255),
      g: Math.round((pair[1]! + m) * 255),
      b: Math.round((pair[2]! + m) * 255),
      a,
    };
  }
  if (label === 'CMYK' && nums.length === 4 && nums.every((n) => n >= 0 && n <= 100)) {
    const [c, m, y, k] = nums.map((n) => n! / 100) as [number, number, number, number];
    return {
      r: Math.round(255 * (1 - c) * (1 - k)),
      g: Math.round(255 * (1 - m) * (1 - k)),
      b: Math.round(255 * (1 - y) * (1 - k)),
      a: state.a,
    };
  }
  return null;
}

function inputFormat(label: string, e: Event) {
  const value = (e.target as HTMLInputElement).value;
  buffers[label] = value;
  const parsed = parseBuffer(label, value);
  invalid[label] = !parsed;
  if (parsed) updateFromRgba(parsed.r, parsed.g, parsed.b, parsed.a);
}
function blurFormat(label: string) {
  remember();
  if (invalid[label]) {
    editing.value = '';
    invalid[label] = false;
    return;
  }
  editing.value = '';
}

function changeNativeColor(e: Event) {
  const parsed = parseColor((e.target as HTMLInputElement).value);
  if (parsed) {
    state.r = parsed.r;
    state.g = parsed.g;
    state.b = parsed.b;
    persist();
  }
}
function changeAlpha(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) {
    state.a = Math.min(1, Math.max(0, value / 100));
    persist();
  }
}
function applyHex(value: string) {
  const parsed = parseColor(value);
  if (parsed) updateFromRgba(parsed.r, parsed.g, parsed.b, value.length === 9 ? parsed.a : state.a);
  remember();
}

interface EyeDropperInstance {
  open(): Promise<{ sRGBHex: string }>;
}
const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;
async function pickScreen() {
  const Ctor = (window as unknown as { EyeDropper?: new () => EyeDropperInstance }).EyeDropper;
  if (!Ctor) return;
  try {
    const result = await new Ctor().open();
    applyHex(result.sRGBHex);
  } catch {
    // 用户取消取色属于正常操作
  }
}

const { copy, status, fallback } = useCopy();
const recentList = computed(() => (d.recent || '').split(',').filter(Boolean));
</script>

<template>
  <div class="color-top tool-card">
    <div class="color-preview-wrap">
      <div
        class="color-preview"
        :style="{ background: `rgba(${state.r}, ${state.g}, ${state.b}, ${state.a})` }"
        aria-label="当前颜色预览"
      />
      <input
        :value="hex(state.r, state.g, state.b)"
        type="color"
        class="native-color"
        aria-label="打开系统色板"
        @input="changeNativeColor"
        @change="remember"
      />
    </div>
    <div class="color-hero-info">
      <div class="bar" style="justify-content: space-between">
        <strong class="hero-hex">{{
          formatColorFormats(state.r, state.g, state.b, state.a)[0]!.value.toUpperCase()
        }}</strong>
        <div class="bar">
          <button v-if="hasEyeDropper" type="button" @click="pickScreen">
            <UiIcon name="search" :size="15" /> 屏幕吸管
          </button>
          <button
            type="button"
            @click="
              copy(formatColorFormats(state.r, state.g, state.b, state.a)[0]!.value);
              remember();
            "
          >
            复制 HEX
          </button>
        </div>
      </div>
      <label class="alpha-row">
        透明度
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          :value="Math.round(state.a * 100)"
          @input="changeAlpha"
        />
        <span class="mono">{{ alphaDraft }}%</span>
      </label>
    </div>
  </div>

  <section class="tool-card formats-card">
    <div
      v-for="f in formats"
      :key="f.label"
      class="format-row"
      :class="{ invalid: invalid[f.label] }"
    >
      <span class="format-label mono">{{ f.label }}</span>
      <span class="swatch-dot" :style="{ background: hex(state.r, state.g, state.b) }" />
      <input
        class="grow format-input mono"
        :aria-label="f.label"
        :value="shown(f.label, f.value)"
        :maxlength="64"
        @focus="
          editing = f.label;
          buffers[f.label] = f.value;
        "
        @input="inputFormat(f.label, $event)"
        @blur="blurFormat(f.label)"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
      <button
        type="button"
        :aria-label="'复制 ' + f.label"
        @click="
          copy(f.value);
          remember();
        "
      >
        复制
      </button>
    </div>
    <small v-if="Object.values(invalid).some(Boolean)" role="alert">
      当前输入格式暂未识别（支持 #RGB、#RRGGBB、rgb()、hsl() 或纯数值），修正后自动同步其余格式
    </small>
  </section>

  <section class="tool-card">
    <div class="palette-block">
      <small class="hint">常用色板</small>
      <div class="swatches">
        <button
          v-for="c in PRESETS"
          :key="c"
          type="button"
          class="swatch-btn"
          :style="{ background: c }"
          :title="c"
          :aria-label="'使用颜色 ' + c"
          @click="applyHex(c)"
        />
      </div>
    </div>
    <div v-if="recentList.length" class="palette-block">
      <div class="bar" style="justify-content: space-between">
        <small class="hint">最近使用</small>
        <button type="button" style="padding: 2px 8px; font-size: 12px" @click="d.recent = ''">
          清除
        </button>
      </div>
      <div class="swatches">
        <button
          v-for="c in recentList"
          :key="c"
          type="button"
          class="swatch-btn"
          :style="{ background: c }"
          :title="c"
          :aria-label="'使用最近颜色 ' + c"
          @click="applyHex(c)"
        />
      </div>
    </div>
  </section>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    aria-label="手动复制色值"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span role="status">{{
      status || '修改任意格式输入框即可同步调色 · HSV 值域为角度与百分比'
    }}</span>
  </footer>
</template>

<style scoped>
.color-top {
  flex-direction: row;
  align-items: center;
  gap: 16px;
}
.color-preview-wrap {
  position: relative;
  flex: none;
  width: 108px;
  height: 108px;
  border-radius: 18px;
  overflow: hidden;
  background: repeating-conic-gradient(#8883 0 25%, transparent 0 50%) 0/16px 16px;
  border: 1px solid var(--meowv-os-divider);
}
.color-preview {
  width: 100%;
  height: 100%;
}
.native-color {
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 28px;
  height: 28px;
  padding: 2px !important;
  border-radius: 50% !important;
  cursor: pointer;
}
.color-hero-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.hero-hex {
  font-size: 24px;
  letter-spacing: 0.5px;
}
.alpha-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.alpha-row input[type='range'] {
  flex: 1;
  background: transparent;
}
.formats-card {
  gap: 4px;
}
.format-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 3px 0;
}
.format-label {
  flex: none;
  width: 46px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}
.swatch-dot {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid #0002;
}
.format-input {
  flex: 1;
}
.format-row.invalid .format-input {
  border-color: #d65945;
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.swatch-btn {
  width: 26px !important;
  height: 26px !important;
  padding: 0 !important;
  border-radius: 50% !important;
  border: 1px solid #0003 !important;
}
.swatch-btn:hover {
  transform: scale(1.12);
}
.palette-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>

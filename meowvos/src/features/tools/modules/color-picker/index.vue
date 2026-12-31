<script setup lang="ts">
import { defaultT } from '@/i18n';
import { useToolCommands } from '../../session/commands';
import { computed, reactive, ref, watch } from 'vue';
import { formatColorFormats, hex, hexWithAlpha, rgbToHsv, parseColor } from '../../shared/colors';
import { useCopy } from '../../shared/useCopy';
import { useKeyedErrorToast } from '../../shared/notifications';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ id?: string; shown?: boolean; draft: Record<string, string> }>();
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

const formats = computed(() =>
  formatColorFormats(state.r, state.g, state.b, state.a).map((f) =>
    f.label === 'HEX' ? { ...f, value: f.value.toUpperCase() } : f,
  ),
);
const hsv = reactive(rgbToHsv(state.r, state.g, state.b));
const background = ref('#ffffff');
function luminance(rgb: number[]) {
  const [r, g, b] = rgb
    .map((x) => x / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
const contrast = computed(() => {
  const bg = parseColor(background.value)!;
  const base = [bg.r, bg.g, bg.b];
  const a = luminance(base),
    b = luminance([state.r, state.g, state.b].map((x, i) => x * state.a + base[i] * (1 - state.a)));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});
function setHsv(h: number, s: number, v: number) {
  hsv.h = h;
  hsv.s = Math.max(0, Math.min(1, s));
  hsv.v = Math.max(0, Math.min(1, v));
  const rgb = parseBuffer('HSV', [h, hsv.s * 100, hsv.v * 100].join(','))!;
  Object.assign(state, rgb);
  persist();
}
function point(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId);
  if (!el.hasPointerCapture(e.pointerId)) return;
  const rect = el.getBoundingClientRect();
  setHsv(hsv.h, (e.clientX - rect.left) / rect.width, 1 - (e.clientY - rect.top) / rect.height);
}
function move(e: KeyboardEvent) {
  if (!e.key.startsWith('Arrow')) return;
  e.preventDefault();
  const step = e.shiftKey ? 0.1 : 0.01;
  setHsv(
    hsv.h,
    hsv.s + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
    hsv.v + (e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0),
  );
}

function shown(label: string, value: string) {
  return editing.value === label ? (buffers[label] ?? '') : value;
}
function updateFromRgba(r: number, g: number, b: number, a = state.a) {
  Object.assign(hsv, rgbToHsv(r, g, b));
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
  track();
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
      x = c * (1 - Math.abs((((((h % 360) + 360) % 360) / 60) % 2) - 1)),
      m = v / 100 - c;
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
    updateFromRgba(parsed.r, parsed.g, parsed.b);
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

const { copy, fallback } = useCopy();
useKeyedErrorToast(
  () =>
    Object.values(invalid).some(Boolean)
      ? defaultT('tools.color-picker.unknownFormatUseRgbRrggbbRgb')
      : '',
  'tools-color-invalid',
);
const recentList = computed(() => (d.recent || '').split(',').filter(Boolean));
const track = useToolCommands(props, () => [
  ['pick', defaultT('tools.color-picker.pickFromScreen'), pickScreen, hasEyeDropper],
  [
    'copy-color',
    defaultT('tools.color-picker.copyColor'),
    () => {
      remember();
      return copy(formats.value[0].value);
    },
  ],
]);
</script>

<template>
  <div class="color-layout">
    <section class="tool-card">
      <div
        class="sv"
        tabindex="0"
        role="group"
        :aria-label="
          defaultT('tools.color-picker.useArrowKeysToAdjustSaturation') +
          Math.round(hsv.s * 100) +
          '% ' +
          Math.round(hsv.v * 100) +
          '%'
        "
        :style="{ backgroundColor: 'hsl(' + hsv.h + ' 100% 50%)' }"
        @pointerdown="point"
        @pointermove="point"
        @pointerup="remember"
        @keydown="move"
        @keyup="remember"
      >
        <i :style="{ left: hsv.s * 100 + '%', top: (1 - hsv.v) * 100 + '%' }" />
      </div>
      <input
        type="range"
        class="hue"
        :aria-label="defaultT('tools.color-picker.hue')"
        :value="hsv.h"
        max="360"
        @input="setHsv(Number(($event.target as HTMLInputElement).value), hsv.s, hsv.v)"
        @change="remember"
      />
      <label class="alpha-row"
        ><input
          type="range"
          :aria-label="defaultT('tools.color-picker.opacity')"
          :style="{
            background:
              'linear-gradient(90deg,transparent,' +
              d.color +
              '),repeating-conic-gradient(#8885 0 25%,transparent 0 50%) 0/12px 12px',
          }"
          :value="alphaDraft"
          @input="changeAlpha"
          @change="remember"
        />{{ alphaDraft }}%</label
      >
      <div class="bar">
        <button :disabled="!hasEyeDropper" @click="pickScreen">
          <UiIcon name="eyedropper" :size="18" />{{ defaultT('tools.color-picker.eyedropper') }}
        </button>
        <label
          >{{ defaultT('tools.color-picker.background') }}<input type="color" v-model="background"
        /></label>
        <span
          >{{ defaultT('tools.color-picker.contrast') }} {{ contrast.toFixed(2) }}:1 ·
          {{
            contrast >= 4.5
              ? defaultT('tools.color-picker.bodyTextPassesAa')
              : defaultT('tools.color-picker.bodyTextFailsAa')
          }}</span
        >
      </div>
      <div v-if="recentList.length" class="palette-block">
        <div class="bar" style="justify-content: space-between">
          <small class="hint">{{ defaultT('tools.color-picker.recent') }}</small>
          <button
            type="button"
            style="padding: 2px 8px; font-size: var(--text-caption-size)"
            @click="d.recent = ''"
          >
            {{ defaultT('common.clear') }}
          </button>
        </div>
        <div class="swatches">
          <button
            v-for="c in recentList"
            :key="c"
            type="button"
            class="swatch-btn"
            :style="{ background: c }"
            :title="c + defaultT('tools.color-picker.rightClickOrPressDeleteTo')"
            @contextmenu.prevent="d.recent = recentList.filter((x) => x !== c).join(',')"
            @keydown.delete.prevent="d.recent = recentList.filter((x) => x !== c).join(',')"
            :aria-label="defaultT('tools.color-picker.useRecentColor') + c"
            @click="applyHex(c)"
          />
        </div>
      </div>
    </section>
    <section class="tool-card formats-card">
      <div class="color-preview-wrap">
        <div
          class="color-preview"
          :style="{ background: `rgba(${state.r}, ${state.g}, ${state.b}, ${state.a})` }"
          :aria-label="defaultT('tools.color-picker.currentColorPreview')"
        />
        <input
          :value="hex(state.r, state.g, state.b)"
          type="color"
          class="native-color"
          :aria-label="defaultT('tools.color-picker.openSystemColorPicker')"
          @input="changeNativeColor"
          @change="remember"
        />
      </div>
      <div
        v-for="f in formats"
        :key="f.label"
        class="format-row"
        :class="{ invalid: invalid[f.label] }"
      >
        <span class="format-label mono">{{ f.label }}</span>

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
          :aria-label="defaultT('tools.color-picker.copy') + f.label"
          @click="
            copy(f.value);
            remember();
          "
        >
          <UiIcon name="copy" :size="18" />
        </button>
      </div>
    </section>
  </div>

  <section class="tool-card">
    <div class="palette-block">
      <small class="hint">{{ defaultT('tools.color-picker.commonColors') }}</small>
      <div class="swatches">
        <button
          v-for="c in PRESETS"
          :key="c"
          type="button"
          class="swatch-btn"
          :style="{ background: c }"
          :title="c"
          :aria-label="defaultT('tools.color-picker.useColor') + c"
          @click="applyHex(c)"
        />
      </div>
    </div>
  </section>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    :aria-label="defaultT('tools.color-picker.copyColorManually')"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span role="status">{{ defaultT('tools.color-picker.editAnyFieldToUpdateAll') }}</span>
  </footer>
</template>

<style scoped>
.color-layout {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  flex: 1;
}
@container (max-width:670px) {
  .color-layout {
    grid-template-columns: 1fr;
  }
}
.sv {
  position: relative;
  touch-action: none;
  cursor: crosshair;
  flex: 1;
  min-height: 165px;
  border-radius: 10px;
  background-image: linear-gradient(transparent, #000), linear-gradient(90deg, #fff, transparent);
}
.sv i {
  position: absolute;
  transform: translate(-50%, -50%);
  border: 2px solid white;
  border-radius: 50%;
  box-shadow: 0 0 3px black;
  width: 15px;
  height: 15px;
}
.color-layout input[type='range'] {
  appearance: none;
  height: 16px;
  padding: 0;
  cursor: pointer;
}
.hue {
  background: linear-gradient(90deg, red, yellow, lime, cyan, blue, magenta, red);
}
.color-layout input[type='range']::-webkit-slider-thumb {
  appearance: none;
  background: white;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  box-shadow: 0 0 4px #0008;
}
.color-preview-wrap {
  position: relative;
  flex: none;
  width: 100%;
  height: 68px;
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
  font-size: var(--text-caption-size);
  font-weight: 600;
  color: var(--text-secondary);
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

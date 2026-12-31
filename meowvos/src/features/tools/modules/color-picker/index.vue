<script setup lang="ts">
import { defaultT } from '@/i18n';
import { useToolCommands } from '../../session/commands';
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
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
const currentHex = computed(() => hex(state.r, state.g, state.b).toUpperCase());
const currentRgba = computed(() => `rgba(${state.r}, ${state.g}, ${state.b}, ${state.a})`);
const backgroundHex = computed(() => background.value.toUpperCase());

function luminance(rgb: number[]) {
  const [r, g, b] = rgb
    .map((x) => x / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
const contrast = computed(() => {
  const bg = parseColor(background.value) ?? { r: 255, g: 255, b: 255 };
  const base = [bg.r, bg.g, bg.b];
  const a = luminance(base),
    b = luminance([state.r, state.g, state.b].map((x, i) => x * state.a + base[i] * (1 - state.a)));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});
const aaPass = computed(() => contrast.value >= 4.5);
const aaaPass = computed(() => contrast.value >= 7);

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
let selectTimer: ReturnType<typeof setTimeout> | undefined;
function focusFormat(label: string, value: string, e: FocusEvent) {
  const el = e.target as HTMLInputElement;
  editing.value = label;
  buffers[label] = value;
  clearTimeout(selectTimer);
  selectTimer = setTimeout(() => {
    if (editing.value === label) el.select();
  }, 0);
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

function swapColors() {
  const prevBg = background.value;
  background.value = hex(state.r, state.g, state.b);
  const parsed = parseColor(prevBg) ?? { r: 255, g: 255, b: 255 };
  updateFromRgba(parsed.r, parsed.g, parsed.b, 1);
}

const recentList = computed(() => (d.recent || '').split(',').filter(Boolean));
const customList = computed(() => (d.custom || '').split(',').filter(Boolean));
const currentSwatchValue = computed(() =>
  hexWithAlpha(state.r, state.g, state.b, state.a).toLowerCase(),
);
function isActiveSwatch(c: string) {
  return c.toLowerCase() === currentSwatchValue.value;
}
function removeRecent(c: string) {
  d.recent = recentList.value.filter((x) => x !== c).join(',');
}
function removeCustom(c: string) {
  d.custom = customList.value.filter((x) => x !== c).join(',');
  emit('dirty', true);
}
function saveCurrentColor() {
  const current = hexWithAlpha(state.r, state.g, state.b, state.a);
  d.custom = [current, ...customList.value.filter((x) => x !== current)].slice(0, 32).join(',');
  emit('dirty', true);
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
const copiedLabel = ref('');
let copyTimer: ReturnType<typeof setTimeout> | undefined;
async function copyFormat(label: string, value: string) {
  const ok = await copy(value);
  if (!ok) return;
  remember();
  copiedLabel.value = label;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedLabel.value = '';
  }, 1500);
}
onBeforeUnmount(() => {
  clearTimeout(copyTimer);
  clearTimeout(selectTimer);
});

useKeyedErrorToast(
  () =>
    Object.values(invalid).some(Boolean)
      ? defaultT('tools.color-picker.unknownFormatUseRgbRrggbbRgb')
      : '',
  'tools-color-invalid',
);
const track = useToolCommands(props, () => [
  ['pick', defaultT('tools.color-picker.pickFromScreen'), pickScreen, hasEyeDropper],
  [
    'copy-color',
    defaultT('tools.color-picker.copyColor'),
    () => {
      remember();
      return copy(formats.value[0]!.value);
    },
  ],
]);
</script>

<template>
  <div class="color-layout">
    <section class="tool-card picker-card">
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
        <i
          :style="{
            left: 'clamp(10px, ' + hsv.s * 100 + '%, calc(100% - 10px))',
            top: 'clamp(10px, ' + (1 - hsv.v) * 100 + '%, calc(100% - 10px))',
          }"
        />
      </div>

      <div
        class="slider-track hue-track"
        :style="{
          '--thumb-color': 'hsl(' + hsv.h + ' 100% 50%)',
          background:
            'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
        }"
      >
        <input
          type="range"
          :aria-label="defaultT('tools.color-picker.hue')"
          :value="hsv.h"
          min="0"
          max="360"
          step="1"
          @input="setHsv(Number(($event.target as HTMLInputElement).value), hsv.s, hsv.v)"
          @change="remember"
        />
      </div>

      <div class="alpha-row">
        <div
          class="slider-track alpha-track"
          :style="{
            '--thumb-color': `rgba(${state.r}, ${state.g}, ${state.b}, ${state.a})`,
            background:
              'linear-gradient(90deg, rgba(' +
              state.r +
              ', ' +
              state.g +
              ', ' +
              state.b +
              ', 0), rgba(' +
              state.r +
              ', ' +
              state.g +
              ', ' +
              state.b +
              ', 1)), repeating-conic-gradient(#8884 0 25%, transparent 0 50%) 0/12px 12px',
          }"
        >
          <input
            type="range"
            :aria-label="defaultT('tools.color-picker.opacity')"
            :value="alphaDraft"
            min="0"
            max="100"
            step="1"
            @input="changeAlpha"
            @change="remember"
          />
        </div>
        <span class="alpha-value mono">{{ alphaDraft }}%</span>
      </div>

      <div class="bar">
        <button type="button" :disabled="!hasEyeDropper" @click="pickScreen">
          <UiIcon name="eyedropper" :size="16" />{{ defaultT('tools.color-picker.eyedropper') }}
        </button>
      </div>

      <div class="palette-section">
        <div v-if="recentList.length" class="palette-block">
          <div class="palette-head">
            <small class="hint">{{ defaultT('tools.color-picker.recent') }}</small>
            <button type="button" class="text-btn" @click="d.recent = ''">
              {{ defaultT('common.clear') }}
            </button>
          </div>
          <div class="swatches">
            <div v-for="c in recentList" :key="c" class="swatch-item">
              <button
                type="button"
                class="swatch-btn"
                :class="{ active: isActiveSwatch(c) }"
                :aria-pressed="isActiveSwatch(c)"
                :style="{ background: c }"
                :title="c + defaultT('tools.color-picker.rightClickOrPressDeleteTo')"
                @contextmenu.prevent="removeRecent(c)"
                @keydown.delete.prevent="removeRecent(c)"
                :aria-label="defaultT('tools.color-picker.useRecentColor') + c"
                @click="applyHex(c)"
              />
              <button
                type="button"
                class="swatch-remove"
                :aria-label="defaultT('tools.color-picker.removeColor') + c"
                @click="removeRecent(c)"
              >
                <UiIcon name="close" :size="10" />
              </button>
            </div>
          </div>
        </div>

        <div class="palette-block">
          <div class="palette-head">
            <small class="hint">{{ defaultT('tools.color-picker.commonColors') }}</small>
          </div>
          <div class="swatches">
            <button
              v-for="c in PRESETS"
              :key="c"
              type="button"
              class="swatch-btn"
              :class="{ active: isActiveSwatch(c) }"
              :aria-pressed="isActiveSwatch(c)"
              :style="{ background: c }"
              :title="c"
              :aria-label="defaultT('tools.color-picker.useColor') + c"
              @click="applyHex(c)"
            />
          </div>
        </div>

        <div class="palette-block">
          <div class="palette-head">
            <small class="hint">{{ defaultT('tools.color-picker.customPalette') }}</small>
            <button type="button" class="text-btn save-btn" @click="saveCurrentColor">
              <UiIcon name="add" :size="13" />{{ defaultT('tools.color-picker.saveCurrentColor') }}
            </button>
          </div>
          <div v-if="customList.length" class="swatches">
            <div v-for="c in customList" :key="c" class="swatch-item">
              <button
                type="button"
                class="swatch-btn"
                :class="{ active: isActiveSwatch(c) }"
                :aria-pressed="isActiveSwatch(c)"
                :style="{ background: c }"
                :title="c + defaultT('tools.color-picker.rightClickOrPressDeleteTo')"
                @contextmenu.prevent="removeCustom(c)"
                @keydown.delete.prevent="removeCustom(c)"
                :aria-label="defaultT('tools.color-picker.useColor') + c"
                @click="applyHex(c)"
              />
              <button
                type="button"
                class="swatch-remove"
                :aria-label="defaultT('tools.color-picker.removeColor') + c"
                @click="removeCustom(c)"
              >
                <UiIcon name="close" :size="10" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="tool-card formats-card">
      <div class="preview-banner" :style="{ backgroundColor: background }">
        <div class="preview-chip" :style="{ background: currentRgba }" aria-hidden="true" />
        <div class="preview-sample">
          <span class="preview-aa" :style="{ color: currentRgba }">Aa</span>
          <span class="preview-hex mono" :style="{ color: currentRgba }">{{ currentHex }}</span>
        </div>
        <label
          class="native-color-btn"
          :title="defaultT('tools.color-picker.openSystemColorPicker')"
        >
          <UiIcon name="palette" :size="16" />
          <input
            :value="hex(state.r, state.g, state.b)"
            type="color"
            class="native-color-input"
            :aria-label="defaultT('tools.color-picker.openSystemColorPicker')"
            @input="changeNativeColor"
            @change="remember"
          />
        </label>
      </div>

      <div class="contrast-box">
        <div class="contrast-main">
          <span class="hint">{{ defaultT('tools.color-picker.contrast') }}</span>
          <strong class="contrast-ratio mono">{{ contrast.toFixed(2) }}:1</strong>
          <span
            class="contrast-badge"
            :class="{ pass: aaPass }"
            :title="
              (aaPass
                ? defaultT('tools.color-picker.bodyTextPassesAa')
                : defaultT('tools.color-picker.bodyTextFailsAa')) + ' (4.5:1)'
            "
          >
            <i class="badge-dot" />AA
          </span>
          <span
            class="contrast-badge"
            :class="{ pass: aaaPass }"
            :title="
              (aaaPass
                ? defaultT('tools.color-picker.aaaPasses')
                : defaultT('tools.color-picker.aaaFails')) + ' (7:1)'
            "
          >
            <i class="badge-dot" />AAA
          </span>
        </div>
        <div class="contrast-bg-row">
          <label class="bg-picker" :title="defaultT('tools.color-picker.background')">
            <input
              type="color"
              v-model="background"
              :aria-label="defaultT('tools.color-picker.background')"
            />
            <span class="mono bg-hex">{{ backgroundHex }}</span>
          </label>
          <div class="bg-quick">
            <button
              type="button"
              class="bg-preset white"
              :class="{ active: backgroundHex === '#FFFFFF' }"
              :aria-label="defaultT('tools.color-picker.whiteBackground')"
              :title="defaultT('tools.color-picker.whiteBackground')"
              @click="background = '#ffffff'"
            />
            <button
              type="button"
              class="bg-preset black"
              :class="{ active: backgroundHex === '#000000' }"
              :aria-label="defaultT('tools.color-picker.blackBackground')"
              :title="defaultT('tools.color-picker.blackBackground')"
              @click="background = '#000000'"
            />
            <button
              type="button"
              class="swap-btn"
              :aria-label="defaultT('tools.color-picker.swapForegroundBackground')"
              :title="defaultT('tools.color-picker.swapForegroundBackground')"
              @click="swapColors"
            >
              <UiIcon name="swap" :size="15" />
            </button>
          </div>
        </div>
      </div>

      <div class="format-list">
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
            :data-format="f.label"
            :value="shown(f.label, f.value)"
            :maxlength="64"
            @focus="focusFormat(f.label, f.value, $event)"
            @input="inputFormat(f.label, $event)"
            @blur="blurFormat(f.label)"
            @keydown.enter="($event.target as HTMLInputElement).blur()"
          />
          <button
            type="button"
            class="copy-btn"
            :class="{ copied: copiedLabel === f.label }"
            :aria-label="
              copiedLabel === f.label
                ? defaultT('tools.color-picker.copiedFormat') + f.label
                : defaultT('tools.color-picker.copy') + f.label
            "
            :title="
              copiedLabel === f.label
                ? defaultT('tools.color-picker.copiedFormat') + f.label
                : defaultT('tools.color-picker.copy') + f.label
            "
            @click="copyFormat(f.label, f.value)"
          >
            <UiIcon :name="copiedLabel === f.label ? 'confirm' : 'copy'" :size="16" />
          </button>
        </div>
      </div>
    </section>
  </div>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    :aria-label="defaultT('tools.color-picker.copyColorManually')"
    @focus="($event.target as HTMLInputElement).select()"
  />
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
  min-height: 180px;
  border-radius: 12px;
  overflow: hidden;
  background-image: linear-gradient(transparent, #000), linear-gradient(90deg, #fff, transparent);
  border: 1px solid #0002;
  outline: none;
}
.sv:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.sv i {
  position: absolute;
  transform: translate(-50%, -50%);
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow:
    0 0 0 1px #0006,
    0 1px 4px #0008;
  width: 18px;
  height: 18px;
  pointer-events: none;
}
.slider-track {
  position: relative;
  height: 22px;
  border-radius: 999px;
  border: 1px solid #0003;
  flex: none;
  box-shadow: inset 0 1px 2px #0002;
}
.slider-track input[type='range'] {
  appearance: none;
  -webkit-appearance: none;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 999px !important;
  background: transparent !important;
  cursor: pointer;
}
.slider-track input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  background: var(--thumb-color, #fff);
  border: 2px solid #fff;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  box-shadow:
    0 0 0 1px #0005,
    0 1px 3px #0007;
}
.slider-track input[type='range']::-moz-range-thumb {
  background: var(--thumb-color, #fff);
  border: 2px solid #fff;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  box-shadow:
    0 0 0 1px #0005,
    0 1px 3px #0007;
}
.alpha-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.alpha-track {
  flex: 1;
}
.alpha-value {
  flex: none;
  width: 42px;
  text-align: right;
  font-size: var(--text-label-size);
  color: var(--text-secondary);
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}
.preview-banner {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 86px;
  padding: 14px 56px 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--meowv-os-divider);
  overflow: hidden;
  transition: background-color 0.12s ease;
}
.preview-chip {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 12px;
  box-shadow:
    0 0 0 1px #0002,
    0 2px 6px #0002;
  background-clip: padding-box;
}
.preview-sample {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.preview-aa {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.1;
}
.preview-hex {
  font-size: var(--text-label-size);
  opacity: 0.85;
}
.native-color-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 0;
  border-radius: 8px;
  background: var(--meowv-os-tile);
  color: var(--text-secondary);
  border: 1px solid var(--meowv-os-divider);
  cursor: pointer;
}
.native-color-btn:hover {
  color: var(--accent);
  background: var(--meowv-os-selected);
}
.native-color-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  padding: 0 !important;
  border: 0 !important;
  cursor: pointer;
}
.contrast-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--field) 70%, transparent);
  border: 1px solid var(--meowv-os-divider);
}
.contrast-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.contrast-ratio {
  font-size: 16px;
  font-weight: 700;
  margin-right: 2px;
}
.contrast-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: var(--text-caption-size);
  font-weight: 600;
  background: var(--meowv-os-tile);
  color: var(--text-secondary);
}
.contrast-badge.pass {
  background: color-mix(in srgb, #199b70 16%, transparent);
  color: var(--text);
}
.badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #d65945;
}
.contrast-badge.pass .badge-dot {
  background: #199b70;
}
.contrast-bg-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.bg-picker {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 3px 8px 3px 4px;
  border-radius: 8px;
  background: var(--field);
  border: 1px solid var(--meowv-os-divider);
  cursor: pointer;
}
.bg-picker input[type='color'] {
  width: 26px;
  height: 26px;
  min-height: 0;
  padding: 2px !important;
  border-radius: 6px !important;
  cursor: pointer;
}
.bg-hex {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.bg-quick {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bg-preset {
  width: 24px;
  height: 24px;
  min-height: 0 !important;
  padding: 0 !important;
  border-radius: 6px !important;
  border: 1px solid #0004 !important;
}
.bg-preset.white {
  background: #ffffff !important;
}
.bg-preset.black {
  background: #111111 !important;
}
.bg-preset.active,
.swatch-btn.active {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.swap-btn {
  width: 28px;
  padding: 0 4px !important;
}
.format-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-evenly;
  gap: 4px;
}
.format-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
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
.copy-btn {
  flex: none;
  width: 34px;
  padding: 0 !important;
}
.copy-btn.copied {
  color: #199b70 !important;
  background: color-mix(in srgb, #199b70 14%, transparent) !important;
}
.palette-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 2px;
}
.palette-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.palette-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 22px;
}
.text-btn {
  min-height: 22px !important;
  padding: 1px 6px !important;
  font-size: var(--text-caption-size) !important;
  color: var(--text-secondary);
  background: transparent !important;
  border: 0;
}
.text-btn:hover {
  background: var(--meowv-os-selected) !important;
  color: var(--accent) !important;
}
.save-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.swatch-item {
  position: relative;
  width: 32px;
  height: 28px;
}
.swatch-btn {
  width: 32px !important;
  height: 28px !important;
  min-height: 0 !important;
  padding: 0 !important;
  border-radius: 8px !important;
  border: 1px solid #0004 !important;
  transition: transform 0.12s ease;
}
.swatch-btn:hover {
  transform: scale(1.08);
}
.swatch-btn.active {
  outline-width: 2px;
  outline-offset: 2px;
}
.swatch-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 16px;
  height: 16px;
  min-height: 0 !important;
  padding: 0 !important;
  border-radius: 50% !important;
  background: var(--meowv-os-tile) !important;
  border: 1px solid var(--meowv-os-divider) !important;
  color: var(--text-secondary) !important;
  display: none;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 3px #0003;
  z-index: 1;
}
.swatch-item:hover .swatch-remove,
.swatch-item:focus-within .swatch-remove {
  display: inline-flex;
}
.swatch-remove:hover {
  color: #d65945 !important;
  background: var(--meowv-os-selected) !important;
}
</style>

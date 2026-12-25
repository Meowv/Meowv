<script setup lang="ts">
import { computed, ref, reactive, watch, onBeforeUnmount } from 'vue';
import { imageActions as ops } from './actions';
import { useFileCommands } from '../../session/commands';
import MarkImage from '../../components/MarkImage.vue';
import { hex } from '../../shared/colors';
import { historyOf } from '../../session/history';
import { combine, defaults, dimensions, paint, palette, type Asset, type Recipe } from './paint';
import { encode, saveFiles, download } from '../../shared/files';
import { move } from '../../shared/move';
import FileDrop from '../../components/FileDrop.vue';
import ImportFiles from '../../components/ImportFiles.vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ action: string; active: boolean; shown?: boolean; incoming?: File }>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean]; handoff: [File] }>();
const {
  state: items,
  commit,
  past,
  future,
  undo,
  redo,
} = historyOf<Asset[]>([], (v) => emit('dirty', v));
const index = ref(0),
  mode = ref(0),
  all = ref(false),
  layout = ref('vertical'),
  format = ref('webp'),
  quality = ref(0.85);
const stage = ref<HTMLElement>(),
  video = ref<HTMLVideoElement>(),
  url = ref(''),
  status = ref(''),
  busy = ref(false),
  swatches = ref<string[]>([]),
  size = ref('');
const picked = ref<File[]>([]);
const included = (a: Asset) => picked.value.includes(a.file);
const current = computed(() => items.value[index.value]),
  batch = computed(() =>
    all.value
      ? items.value
      : picked.value.length
        ? items.value.filter(included)
        : [5, 9, 10].includes(mode.value)
          ? items.value
          : current.value
            ? [current.value]
            : [],
  );
const gif = reactive({ start: 0, end: 2, fps: 6, side: 480, loop: true, bg: '#ffffff' });
const a4 = ref(false),
  margin = ref(0);
const edit = reactive({
  ...defaults,
  corners: [...defaults.corners],
  margins: [...defaults.margins],
});
const keys: (keyof Recipe)[][] = [
  ['aspect', 'left', 'right', 'top', 'bottom'],
  ['width', 'height', 'percent'],
  ['radius', 'corners', 'splitRadius'],
  ['padding', 'margins', 'splitPadding', 'bg', 'transparent'],
  ['logo', 'position', 'mark', 'opacity', 'angle', 'tile', 'ink'],
];
let generation = 0,
  drag = -1,
  task = new AbortController();
watch(
  () => [props.shown, props.action],
  () => {
    if (props.shown && props.action)
      mode.value = Math.max(
        0,
        ops.findIndex((a) => a === props.action),
      );
  },
  { immediate: true },
);
watch(
  () => props.active,
  (active) => {
    if (!active) video.value?.pause();
  },
);
watch(items, (list) => {
  picked.value = picked.value.filter((f) => list.some((a) => a.file === f));
  index.value = Math.max(0, Math.min(index.value, list.length - 1));
});
watch([current, mode], () => {
  const r = current.value?.recipe ?? defaults;
  Object.assign(edit, r, { corners: [...r.corners], margins: [...r.margins] });
});
async function add(files: File[]) {
  if (busy.value || !files.length) return;
  task = new AbortController();
  busy.value = true;
  status.value = '';
  const list = [...items.value];
  try {
    for (const file of files) {
      task.signal.throwIfAborted();
      if (
        file.size > 128 * 1024 ** 2 ||
        list.length >= 50 ||
        list.reduce((s, x) => s + x.file.size, file.size) > 256 * 1024 ** 2
      )
        throw Error('请拆批，单个文件限 128 MiB，最多 50 张、合计 256 MiB');
      if (file.type.startsWith('video/')) {
        if (url.value && !confirm('替换当前视频？')) continue;
        if (url.value) URL.revokeObjectURL(url.value);
        url.value = URL.createObjectURL(file);
        mode.value = 11;
        emit('dirty', true);
        continue;
      }
      if (!/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type)) {
        status.value += ' 不支持 ' + file.name;
        continue;
      }
      try {
        const bitmap = await createImageBitmap(file);
        const { width: w, height: h } = bitmap;
        bitmap.close();
        if (w * h > 32000000) throw Error();
        list.push({ file, w, h, recipe: { ...defaults } });
      } catch {
        status.value += ' 无法解码或超过 3200 万像素 · ' + file.name;
      }
    }
  } catch (e) {
    status.value = String(e);
  } finally {
    if (!task.signal.aborted && list.length > items.value.length) commit(list);
    busy.value = false;
  }
}
watch(
  () => props.incoming,
  async (file) => {
    if (file) {
      const before = items.value.length;
      await add([file]);
      emit('received', items.value.length > before);
    }
  },
  { immediate: true },
);
function position(key: 'x' | 'y' | 'zoom', e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (
    !Number.isInteger(value) ||
    value < (key === 'zoom' ? 1 : 0) ||
    value > (key === 'zoom' ? 500 : 16000)
  ) {
    status.value = '请检查图层位置和缩放';
    return;
  }
  commit(items.value.map((a) => (a === current.value ? { ...a, [key]: value } : a)));
}
function reorder(i: number) {
  if (drag < 0 || busy.value) return;
  commit(move(items.value, drag, i));
  index.value = i;
  drag = -1;
}
function edited() {
  const delta = Object.fromEntries(
    keys[mode.value].map((k) => [k, Array.isArray(edit[k]) ? [...edit[k]] : edit[k]]),
  );
  const next = items.value.map((a) =>
    batch.value.includes(a) ? { ...a, recipe: { ...a.recipe, ...delta } } : a,
  );
  return next;
}
function apply() {
  try {
    const next = edited();
    next.forEach(dimensions);
    commit(next);
    status.value = '已应用';
  } catch (e) {
    status.value = String(e);
  }
}
watch(
  [current, items, batch, mode, layout, format, quality, () => props.active, edit],
  async (_, __, cleanup) => {
    const id = ++generation;
    size.value = '';
    swatches.value = [];
    if (!current.value || mode.value === 11 || !props.active) return;
    try {
      const jpeg = format.value === 'jpeg' && mode.value < 9;
      let stale = false;
      cleanup(() => {
        stale = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 90));
      if (stale) return;
      const preview = mode.value <= 4 ? edited()[index.value] : current.value;
      const c =
        mode.value === 5
          ? await combine(batch.value, layout.value, jpeg, 1200)
          : await paint(preview, jpeg, 1200);
      if (id !== generation) return;
      stage.value?.replaceChildren(c);
      swatches.value = palette(c);
      const { width, height } = dimensions(preview);
      size.value =
        width + ' × ' + height + ' · 原图 ' + Math.ceil(current.value.file.size / 1024) + ' KB';
      if ([7, 8].includes(mode.value) && width * height <= 24000000) {
        const blob = await encode(
          await paint(current.value, jpeg),
          'image/' + format.value,
          quality.value,
        );
        if (id === generation) size.value += ' → ' + Math.ceil(blob.size / 1024) + ' KB';
      }
    } catch (e) {
      if (id === generation) {
        stage.value?.replaceChildren();
        status.value = String(e);
      }
    }
  },
);
function sample(e: MouseEvent) {
  if (!(e.target instanceof HTMLCanvasElement) || mode.value !== 6) return;
  const c = e.target,
    r = c.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) * c.width) / r.width),
    y = Math.floor(((e.clientY - r.top) * c.height) / r.height);
  const [a, b, d] = c.getContext('2d')!.getImageData(x, y, 1, 1).data;
  swatches.value = [hex(a, b, d), ...swatches.value.slice(0, 6)];
  status.value = '预览坐标 ' + x + ', ' + y;
}
async function copy(c: string) {
  try {
    await navigator.clipboard.writeText(c);
    status.value = '已复制 ' + c;
  } catch {
    status.value = c;
  }
}
async function save(handoff = false) {
  if (busy.value) return;
  busy.value = true;
  task = new AbortController();
  const { signal } = task,
    selected = batch.value;
  const original = current.value?.recipe;
  if (
    mode.value <= 4 &&
    original &&
    keys[mode.value].some((k) =>
      Array.isArray(edit[k]) ? String(edit[k]) !== String(original[k]) : edit[k] !== original[k],
    )
  ) {
    busy.value = false;
    status.value = '请先应用参数，再导出';
    return;
  }
  try {
    if (mode.value === 9) {
      const { documentFrom } = await import('./export');
      if (!Number.isFinite(margin.value) || margin.value < 0 || margin.value > 200)
        throw Error('边距范围为 0–200');
      const file = await documentFrom(selected, a4.value, margin.value, signal);
      signal.throwIfAborted();
      if (handoff) {
        emit('handoff', file);
        return;
      }
      download(file, file.name);
    } else if (mode.value >= 10) {
      const { animate } = await import('./export');
      if (mode.value === 11 && (!video.value || !video.value.videoWidth))
        throw Error('视频尚未就绪');
      video.value?.pause();
      const result = await animate(
        selected,
        mode.value === 11 ? video.value : undefined,
        gif,
        signal,
        (s) => (status.value = s),
      );
      signal.throwIfAborted();
      download(result, 'animation.gif');
    } else {
      const files = [],
        jpeg = format.value === 'jpeg';
      for (const [i, a] of selected.entries()) {
        signal.throwIfAborted();
        status.value = '处理 ' + (i + 1) + ' / ' + selected.length;
        const c =
          mode.value === 5 ? await combine(selected, layout.value, jpeg) : await paint(a, jpeg);
        files.push({
          blob: await encode(c, 'image/' + format.value, quality.value),
          name:
            i +
            1 +
            '-' +
            (mode.value === 5 ? 'merged' : a.file.name.replace(/\.[^.]+$/, '')) +
            '.' +
            format.value,
        });
        if (mode.value === 5) break;
      }
      signal.throwIfAborted();
      await saveFiles(files, 'images', signal);
    }
    status.value = '已开始下载';
    if (selected.length === items.value.length && !url.value) emit('dirty', false);
  } catch (e) {
    status.value = signal.aborted ? '已取消' : String(e);
  } finally {
    busy.value = false;
  }
}
onBeforeUnmount(() => {
  generation++;
  task.abort();
  if (url.value) URL.revokeObjectURL(url.value);
});
useFileCommands(
  props,
  busy,
  () => (mode.value === 11 ? !!url.value : !!batch.value.length),
  () => save(),
  { past, future, undo, redo },
);
</script>
<template>
  <div class="bar">
    <ImportFiles
      label="选择图片或视频"
      accept="image/*,video/*"
      multiple
      :disabled="busy"
      @files="add"
    />
    <select v-model="mode" aria-label="图片操作" :disabled="busy">
      <option v-for="(op, i) in ops" :key="op" :value="i">{{ op }}</option>
    </select>
    <template v-if="past.length || future.length"
      ><button :disabled="busy || !past.length" @click="undo">撤销</button
      ><button :disabled="busy || !future.length" @click="redo">重做</button></template
    >
    <button v-if="busy" @click="task.abort()">取消</button>
    <button
      v-else-if="mode === 11 ? url : items.length"
      class="primary"
      :disabled="mode === 11 ? !url : !batch.length"
      @click="save()"
    >
      导出{{ mode >= 10 ? ' GIF' : mode === 9 ? ' PDF' : ' ' + format.toUpperCase() }}
    </button>
  </div>
  <div v-if="items.length && mode !== 11" class="strip">
    <label v-for="(a, i) in items" :key="i"
      ><input
        :checked="included(a)"
        @change="picked = included(a) ? picked.filter((f) => f !== a.file) : [...picked, a.file]"
        type="checkbox"
        :disabled="busy || all"
        :aria-label="'选择第 ' + (i + 1) + ' 张'"
      /><button
        :disabled="busy"
        :aria-pressed="index === i"
        :draggable="!busy"
        @dragend="drag = -1"
        @dragstart.stop="drag = i"
        @dragover.prevent.stop
        @drop.prevent.stop="reorder(i)"
        @click="index = i"
      >
        {{ i + 1 }} · {{ a.file.name }}
      </button></label
    >
    <button :disabled="busy" @click="commit(items.filter((_, i) => i !== index))">移除当前</button>
  </div>
  <fieldset v-if="mode === 11 ? url : items.length" :disabled="busy" class="bar">
    <label v-if="mode !== 11"><input v-model="all" type="checkbox" />全部图片</label
    ><small v-if="mode !== 11 && items.length">处理 {{ batch.length }} 张</small>
    <template v-if="mode === 0"
      ><select v-model.number="edit.aspect" aria-label="裁剪比例">
        <option :value="0">自由比例</option>
        <option
          v-for="ratio in [
            [1, 1],
            [4, 3],
            [3, 4],
            [16, 9],
            [9, 16],
          ]"
          :key="ratio.join()"
          :value="ratio[0] / ratio[1]"
        >
          {{ ratio.join(' ∶ ') }}
        </option></select
      ><label v-for="(name, k) in { left: '左', right: '右', top: '上', bottom: '下' }" :key="k"
        >裁掉{{ name }}<input v-model.number="edit[k]" type="number" min="0" />px</label
      ></template
    >
    <template v-if="mode === 1"
      ><label>最大宽<input v-model.number="edit.width" type="number" min="0" /></label
      ><label>最大高<input v-model.number="edit.height" type="number" min="0" /></label
      ><label>缩放 %<input v-model.number="edit.percent" type="number" min="1" /></label
      ><small>等比缩放，0 不限宽高</small></template
    >
    <template v-if="mode === 2"
      ><label><input v-model="edit.splitRadius" type="checkbox" />独立圆角</label
      ><template v-if="edit.splitRadius"
        ><label v-for="(label, i) in ['左上', '右上', '右下', '左下']" :key="i"
          >{{ label
          }}<input v-model.number="edit.corners[i]" type="number" min="0" /></label></template
      ><label v-else>半径<input v-model.number="edit.radius" type="number" min="0" /></label
    ></template>
    <template v-if="mode === 3"
      ><label><input v-model="edit.splitPadding" type="checkbox" />独立边距</label
      ><template v-if="edit.splitPadding"
        ><label v-for="(label, i) in ['上', '右', '下', '左']" :key="i"
          >{{ label
          }}<input v-model.number="edit.margins[i]" type="number" min="0" /></label></template
      ><label v-else>四边留白<input v-model.number="edit.padding" type="number" min="0" /></label
      ><label><input v-model="edit.transparent" type="checkbox" />透明</label
      ><input v-model="edit.bg" type="color" aria-label="背景"
    /></template>
    <template v-if="mode === 4"
      ><MarkImage v-model="edit.logo" /><select v-model="edit.position" aria-label="水印位置">
        <option value="top">上方</option>
        <option value="center">居中</option>
        <option value="bottom">下方</option></select
      ><input v-if="!edit.logo" v-model="edit.mark" placeholder="水印文字" /><input
        v-model="edit.ink"
        type="color"
        aria-label="水印颜色"
      /><label
        >透明度<input
          v-model.number="edit.opacity"
          type="range"
          min="0"
          max="1"
          step=".05" /></label
      ><label>角度<input v-model.number="edit.angle" type="number" /></label
      ><label><input v-model="edit.tile" type="checkbox" />平铺</label></template
    >
    <button v-if="mode <= 4" :disabled="!batch.length" @click="apply">
      应用到 {{ batch.length }} 张
    </button>
    <template v-if="mode === 5"
      ><select v-model="layout" aria-label="排列">
        <option value="vertical">竖排</option>
        <option value="horizontal">横排</option>
        <option value="free">自由排列</option></select
      ><template v-if="layout === 'free' && current"
        ><label v-for="(label, k) in { x: 'X', y: 'Y', zoom: '缩放 %' }" :key="k"
          >{{ label
          }}<input
            type="number"
            :value="current[k] ?? (k === 'zoom' ? 100 : 0)"
            @change="position(k, $event)" /></label
        ><small>拖动素材改层级，后者在上</small></template
      ></template
    >
    <template v-if="mode === 6"
      ><small>点击处理后的预览取色</small
      ><button
        v-for="(c, i) in swatches"
        :key="i"
        :style="{ borderBottom: '5px solid ' + c }"
        @click="copy(c)"
      >
        {{ c }}
      </button></template
    >
    <template v-if="[7, 8, 5].includes(mode)"
      ><select v-model="format" aria-label="格式">
        <option>webp</option>
        <option>png</option>
        <option>jpeg</option></select
      ><label v-if="format !== 'png'"
        >质量 {{ quality
        }}<input v-model.number="quality" type="range" min=".1" max="1" step=".05" /></label
    ></template>
    <template v-if="mode === 9"
      ><label><input v-model="a4" type="checkbox" />A4 纸张</label
      ><label>边距<input v-model.number="margin" type="number" min="0" max="200" /></label
      ><button :disabled="!batch.length" @click="save(true)">交给 PDF 工具</button></template
    >
    <template v-if="mode >= 10"
      ><template v-if="mode === 11"
        ><label>开始秒<input v-model.number="gif.start" type="number" min="0" /></label
        ><label>结束秒<input v-model.number="gif.end" type="number" min="0" /></label></template
      ><label>长边<input v-model.number="gif.side" type="number" max="720" /></label
      ><label>帧率<input v-model.number="gif.fps" type="number" /></label
      ><label><input v-model="gif.loop" type="checkbox" />循环</label
      ><input v-model="gif.bg" type="color" aria-label="背景"
    /></template>
  </fieldset>
  <small v-if="status || size" role="status">{{ status }} {{ size }}</small>
  <div
    class="stage"
    tabindex="0"
    @dragover.prevent.stop
    @drop.prevent.stop="add(Array.from($event.dataTransfer?.files ?? []))"
    @paste.stop="add(Array.from($event.clipboardData?.files ?? []))"
  >
    <video
      v-if="mode === 11 && url"
      ref="video"
      :src="url"
      muted
      controls
      @loadedmetadata="gif.end = Math.min(video!.duration, 3)"
      @error="status = '无法解码，请换用浏览器支持的视频格式'"
    />
    <div v-else-if="mode !== 11 && current" ref="stage" class="painting" @click="sample" />
    <FileDrop v-else :type="mode === 11 ? 'video' : 'image'" />
  </div>
</template>
<style scoped>
.strip {
  display: flex;
  gap: 6px;
  overflow: auto;
  flex: none;
}
.strip button {
  flex: none;
  white-space: nowrap;
}
.stage,
.painting {
  flex: 1;
  display: grid;
  place-items: center;
  min-height: 140px;
  height: 100%;
  overflow: hidden;
}
.painting {
  width: 100%;
  background: repeating-conic-gradient(#8882 0 25%, transparent 0 50%) 0/18px 18px;
}
.painting :deep(canvas),
video {
  max-height: 100%;
  min-height: 0;
  max-width: 100%;
}
.stage,
.painting {
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}
</style>

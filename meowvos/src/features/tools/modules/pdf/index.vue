<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { move } from '../../shared/move';
import { buildPdf, range, type Page } from './pages';
import { reader, render } from './render';
import Thumb from './Thumb.vue';
import { historyOf } from '../../session/history';
import { encode, saveFiles } from '../../shared/files';
import FileDrop from '../../components/FileDrop.vue';
import ImportFiles from '../../components/ImportFiles.vue';
import { useFileCommands } from '../../session/commands';
import MarkImage from '../../components/MarkImage.vue';
import { pdfActions } from './actions';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ action: string; active: boolean; shown?: boolean; incoming?: File }>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();
const {
  state: pages,
  commit,
  past,
  future,
  undo,
  redo,
} = historyOf<Page[]>([], (v) => emit('dirty', v));
const release: (() => Promise<void>)[] = [];
const docs: PDFDocument[] = [],
  readers: PDFDocumentProxy[] = [],
  names: string[] = [];
const selected = ref<number[]>([]),
  expanded = ref(0),
  status = ref(''),
  busy = ref(false),
  selection = ref('');
const mode = ref(pdfActions[1] as string),
  mark = ref(''),
  start = ref(1),
  skip = ref(false),
  group = ref(1),
  renumber = ref(false),
  side = ref(1600),
  format = ref('png');
const logo = ref<HTMLCanvasElement>(),
  position = ref('bottom'),
  pattern = ref('{n}'),
  each = ref(false),
  sourceFilter = ref(-1);
let next = 0,
  drag = -1,
  total = 0,
  task = new AbortController();
const chosen = computed(() => pages.value.filter((p) => selected.value.includes(p.id)));
watch(sourceFilter, () => {
  expanded.value = 0;
  selected.value = [];
});
watch(pages, () => {
  if (!pages.value.some((p) => p.source === sourceFilter.value)) sourceFilter.value = -1;
  selected.value = chosen.value.map((p) => p.id);
  expanded.value = 0;
});
watch(
  () => [props.shown, props.action],
  () => {
    if (props.shown && props.action) mode.value = props.action;
  },
  { immediate: true },
);
function selectRange() {
  try {
    selected.value = range(selection.value, pages.value);
    status.value = '';
  } catch (e) {
    status.value = String(e);
  }
}
function toggle(id: number) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((x) => x !== id)
    : [...selected.value, id];
}
function change(fn: (p: Page, i: number) => Page) {
  commit(
    pages.value.map((p, i) =>
      !selected.value.length || selected.value.includes(p.id) ? fn(p, i) : p,
    ),
  );
}
function duplicate() {
  commit(
    pages.value.flatMap((p) => (selected.value.includes(p.id) ? [p, { ...p, id: ++next }] : [p])),
  );
}
function number(p: Page, list = pages.value) {
  return (Number.isInteger(start.value) ? start.value : 1) + list.indexOf(p) - (skip.value ? 1 : 0);
}
function display(p: Page, list = pages.value) {
  return skip.value && p === list[0] ? { ...p, numbered: false } : p;
}
async function run(work: (signal: AbortSignal) => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  status.value = '';
  task = new AbortController();
  try {
    await work(task.signal);
  } catch (e) {
    status.value = task.signal.aborted ? '已取消' : String(e);
  } finally {
    busy.value = false;
  }
}
const insert = ref(false);
function add(files: File[]) {
  return run(async (signal) => {
    const failed: string[] = [];
    let offset =
      insert.value && chosen.value.length
        ? pages.value.indexOf(chosen.value.at(-1)!) + 1
        : pages.value.length;
    for (const file of files) {
      signal.throwIfAborted();
      try {
        if (total + file.size > 128 * 1024 ** 2) throw Error('总大小超过 128 MiB');
        const bytes = await file.arrayBuffer();
        const doc = await PDFDocument.load(bytes);
        if (!doc.getPageCount() || doc.getPageCount() + pages.value.length > 500)
          throw Error('请限制在 1–500 页');
        const proxy = await reader(bytes.slice(0));
        if (signal.aborted) {
          await proxy.destroy();
          return;
        }
        const source = docs.length;
        docs.push(doc);
        readers.push(proxy.doc);
        release.push(proxy.destroy);
        names.push(file.name);
        total += file.size;
        const nextPages = [...pages.value];
        nextPages.splice(
          offset,
          0,
          ...doc.getPageIndices().map((index) => ({ index, source, id: ++next, angle: 0 })),
        );
        offset += doc.getPageCount();
        commit(nextPages);
      } catch (e) {
        failed.push(
          file.name +
            ' · ' +
            (e instanceof Error && e.message.includes('超过')
              ? e.message
              : '加密、损坏或超出页数限制'),
        );
      }
    }
    status.value = failed.join('，');
  });
}
watch(
  () => props.incoming,
  async (file) => {
    if (file) {
      const before = pages.value.length;
      await add([file]);
      emit('received', pages.value.length > before);
    }
  },
  { immediate: true },
);
function save(kind: 'all' | 'partial' | 'split' | 'images') {
  const subset =
    kind === 'all' || kind === 'split' || !chosen.value.length ? pages.value : chosen.value;
  const list = renumber.value && kind === 'partial' ? subset : pages.value;
  const numbered = subset.map((p) => ({ ...display(p, list), num: number(p, list) }));
  const size =
    kind === 'images' || (kind === 'partial' && each.value)
      ? 1
      : kind === 'split'
        ? Math.floor(group.value)
        : numbered.length;
  if (!(size > 0)) {
    status.value = '请输入有效页数';
    return;
  }
  void run(async (signal) => {
    const files = [];
    for (let i = 0; i < numbered.length; i += size) {
      signal.throwIfAborted();
      status.value = '正在处理 ' + (i + 1) + ' / ' + numbered.length;
      const p = numbered[i],
        image = kind === 'images';
      const blob = image
        ? await encode(
            await render(readers[p.source], p, p.num, side.value),
            'image/' + format.value,
          )
        : await buildPdf(numbered.slice(i, i + size), docs, (x) => (x as typeof p).num, signal);
      files.push({ blob, name: 'pages-' + (i + 1) + '.' + (image ? format.value : 'pdf') });
    }
    signal.throwIfAborted();
    await saveFiles(files, 'pages', signal);
    status.value = '已开始下载';
    if (kind === 'all') emit('dirty', false);
  });
}
onBeforeUnmount(() => {
  task.abort();
  release.forEach((dispose) => void dispose());
});
useFileCommands(
  props,
  busy,
  () => !!pages.value.length,
  () => save('all'),
  { past, future, undo, redo },
);
</script>
<template>
  <div class="bar">
    <ImportFiles
      label="添加 PDF"
      accept=".pdf,application/pdf"
      multiple
      :disabled="busy"
      @files="add"
    /><select v-model="mode" aria-label="操作">
      <option v-for="m in pdfActions" :key="m">{{ m }}</option>
    </select>
    <template v-if="past.length || future.length"
      ><button :disabled="busy || !past.length" @click="undo">撤销</button
      ><button :disabled="busy || !future.length" @click="redo">重做</button></template
    ><button
      v-if="pages.length"
      class="primary"
      :disabled="busy || !pages.length"
      @click="save('all')"
    >
      导出 PDF</button
    ><button v-if="busy" @click="task.abort()">取消</button>
  </div>
  <small>仅生成副本，签名、表单、书签和批注可能丢失。{{ status }}</small>
  <fieldset v-if="pages.length" :disabled="busy" class="bar">
    <label v-if="chosen.length"><input v-model="insert" type="checkbox" />插入选区后</label
    ><select v-model="sourceFilter" aria-label="来源">
      <option :value="-1">所有来源</option>
      <option v-for="(name, i) in names" :key="i" :value="i">{{ name }}</option>
    </select>
    <button
      @click="
        selected = selected.length
          ? []
          : pages.filter((p) => sourceFilter === -1 || p.source === sourceFilter).map((p) => p.id)
      "
    >
      {{ selected.length ? '取消选择' : '全选' }}</button>已选 {{ chosen.length }} /
    {{ pages.length }}
    <input
      v-model="selection"
      style="width: 98px"
      placeholder="1,3-5"
      @keydown.enter="selectRange"
    /><button @click="selectRange">选页</button>
    <button
      :disabled="!chosen.length"
      @click="change((p) => ({ ...p, angle: (p.angle + 90) % 360 }))"
    >
      右转
    </button>
    <button
      :disabled="!chosen.length"
      @click="change((p) => ({ ...p, angle: (p.angle + 270) % 360 }))"
    >
      左转
    </button>
    <button :disabled="!chosen.length || pages.length + chosen.length > 500" @click="duplicate">
      复制
    </button>
    <button
      :disabled="!chosen.length"
      @click="commit(pages.filter((p) => !selected.includes(p.id)))"
    >
      删除
    </button>
    <template v-if="mode === pdfActions[4]"
      ><MarkImage v-model="logo" /><input
        v-if="!logo"
        v-model="mark"
        placeholder="水印文字，留空移除"
      /><button @click="change((p) => ({ ...p, mark, logo }))">
        应用到{{ chosen.length ? '选区' : '全部' }}
      </button></template
    >
    <template v-if="mode === pdfActions[5]"
      ><select v-model="position" aria-label="页码位置">
        <option value="bottom">页脚</option>
        <option value="top">页眉</option></select
      ><input v-model="pattern" placeholder="格式，如 第 {n} 页" maxlength="40" /><label
        >起始<input v-model.number="start" type="number" @change="emit('dirty', true)" /></label
      ><label><input v-model="skip" type="checkbox" @change="emit('dirty', true)" />跳过封面</label
      ><button
        @click="
          change((p) => ({
            ...p,
            numbered: true,
            position,
            pattern: pattern.includes('{n}') ? pattern : '{n}',
          }))
        "
      >
        添加到{{ chosen.length ? '选区' : '全部' }}</button
      ><button @click="change((p) => ({ ...p, numbered: false }))">移除页码</button></template
    >
    <template v-if="mode === pdfActions[6]"
      ><label>每份页数<input v-model.number="group" type="number" min="1" /></label
      ><button @click="save('split')">
        拆分为 {{ Math.ceil(pages.length / group) }} 份
      </button></template
    >
    <template v-if="mode === pdfActions[7]"
      ><label><input v-model="each" type="checkbox" />逐页输出</label
      ><label><input v-model="renumber" type="checkbox" />重新编号</label
      ><button :disabled="!chosen.length" @click="save('partial')">提取选区</button></template
    >
    <template v-if="mode === pdfActions[8]"
      ><label>长边 px<input v-model.number="side" type="number" min="1" max="4096" /></label
      ><select v-model="format">
        <option>png</option>
        <option>jpeg</option>
        <option>webp</option></select
      ><button :disabled="side < 1 || side > 4096" @click="save('images')">
        导出{{ chosen.length ? '选区' : '全部' }}图片
      </button></template
    >
  </fieldset>
  <div
    class="pages"
    :class="{ empty: !pages.length }"
    tabindex="0"
    @paste.stop="add(Array.from($event.clipboardData?.files ?? []))"
    @dragover.prevent.stop
    @drop.prevent.stop="add(Array.from($event.dataTransfer?.files ?? []))"
  >
    <FileDrop v-if="!pages.length" type="pdf" />
    <div
      v-for="(p, i) in pages"
      v-show="
        (!expanded || expanded === p.id) && (sourceFilter === -1 || sourceFilter === p.source)
      "
      :key="p.id"
      :class="{ expanded: expanded === p.id }"
      :draggable="!busy"
      @dragstart.stop="drag = i"
      @dragend="drag = -1"
      @drop.stop.prevent="
        drag >= 0 ? commit(move(pages, drag, i)) : add(Array.from($event.dataTransfer?.files ?? []))
      "
    >
      <button
        :aria-pressed="selected.includes(p.id)"
        :title="names[p.source]"
        @click="toggle(p.id)"
        @dblclick="expanded = expanded ? 0 : p.id"
      >
        <Thumb
          :page="display(p)"
          :doc="readers[p.source]"
          :num="number(p)"
          :large="expanded === p.id"
        /><small>{{ i + 1 }} · {{ names[p.source] }} ({{ p.index + 1 }})</small>
      </button>
      <div class="bar">
        <button :disabled="busy || !i" @click="commit(move(pages, i, i - 1))">前移</button
        ><button :disabled="busy || i === pages.length - 1" @click="commit(move(pages, i, i + 1))">
          后移</button
        ><button v-if="expanded" @click="expanded = 0">总览</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.pages {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  gap: 12px;
  min-height: 150px;
  flex: 1;
  overflow: auto;
  align-content: start;
}
.pages.empty {
  align-content: stretch;
  min-height: 120px;
}

.expanded {
  grid-column: 1/-1;
  text-align: center;
  padding-block: 20px;
}
.pages > div > button {
  width: 100%;
  flex-direction: column;
}
.pages button[aria-pressed='true'] {
  box-shadow: inset 0 0 0 2px var(--accent);
}
.pages small {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pages .bar {
  justify-content: center;
  font-size: 12px;
}
</style>

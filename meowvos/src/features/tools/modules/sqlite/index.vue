<script setup lang="ts">
import { ref, shallowRef, onBeforeUnmount } from 'vue';
import ImportFiles from '../../components/ImportFiles.vue';
import { download } from '../../shared/files';
defineOptions({ inheritAttrs: false });
const emit = defineEmits<{ dirty: [boolean] }>();
const sql = ref('SELECT sqlite_version();'),
  status = ref(''),
  busy = ref(false),
  page = ref(0);
const snapshot = shallowRef<Uint8Array<ArrayBuffer>>(),
  rows = shallowRef<string[][]>([]),
  columns = ref<string[]>([]),
  schema = ref<string[]>([]);
let disposed = false;
let worker: Worker | undefined, timer: number | undefined;
function stop(message = '已停止，保留上次成功执行的副本。') {
  worker?.terminate();
  worker = undefined;
  clearTimeout(timer);
  busy.value = false;
  status.value = message;
}
async function load([file]: File[]) {
  if (!file || busy.value) return;
  if (file.size > 64 * 1024 ** 2) {
    status.value = '最大支持 64 MiB';
    return;
  }
  if (snapshot.value && !confirm('要替换当前内存副本吗？')) return;
  try {
    run(new Uint8Array(await file.arrayBuffer()));
  } catch {
    status.value = '读取失败';
  }
}
function run(input?: Uint8Array) {
  if (disposed || busy.value) return;
  busy.value = true;
  status.value = '正在本机执行…';
  worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' });
  timer = window.setTimeout(() => stop('已超时，保留上次成功执行的副本。'), 20000);
  worker.onerror = () => stop('数据库加载失败，请重试。');
  worker.onmessage = ({ data }) => {
    if (data.error) {
      stop(data.error);
      return;
    }
    snapshot.value = data.bytes;
    rows.value = data.rows;
    columns.value = data.columns;
    schema.value = data.schema;
    page.value = 0;
    emit('dirty', !input);
    stop('已完成 · ' + data.count + ' 行，最多显示前 5000 行，每格最多 2048 字符');
  };
  worker.postMessage({
    sql: input ? 'PRAGMA schema_version' : sql.value,
    bytes: input ?? snapshot.value,
  });
}
function save() {
  if (snapshot.value) {
    download(new Blob([snapshot.value]), 'copy.sqlite');
    status.value = '已开始下载';
    emit('dirty', false);
  }
}
onBeforeUnmount(() => {
  disposed = true;
  stop();
});
</script>
<template>
  <div class="bar">
    <ImportFiles
      accept=".db,.sqlite,.sqlite3"
      label="导入数据库"
      :disabled="busy"
      @files="load"
    /><button :disabled="busy" @click="run()">执行 SQL</button
    ><button v-if="busy" @click="stop()">停止</button
    ><button :disabled="!snapshot || busy" @click="save">导出副本</button>
  </div>
  <small>仅在本机运行。每次执行从上次成功的数据库副本开始，事务请在同一次执行中提交。</small>
  <details>
    <summary>表结构</summary>
    <pre>{{ schema.join('\n') }}</pre>
  </details>
  <textarea
    v-model="sql"
    spellcheck="false"
    @input="emit('dirty', true)"
    @keydown.ctrl.enter.prevent="run()"
    @keydown.meta.enter.prevent="run()"
  />
  <small role="status">{{ status }}</small>
  <div v-if="columns.length" class="bar">
    <button :disabled="!page" @click="page--">上一页</button>{{ page + 1
    }}<button :disabled="(page + 1) * 50 >= rows.length" @click="page++">下一页</button>
  </div>
  <div style="overflow: auto; max-height: 50%; user-select: text">
    <table>
      <thead>
        <tr>
          <th v-for="(c, i) in columns" :key="i">{{ c }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows.slice(page * 50, page * 50 + 50)" :key="i">
          <td v-for="(v, j) in row" :key="j">{{ v }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
td,
th {
  padding: 6px 12px;
  white-space: nowrap;
  text-align: left;
}
tr:nth-child(odd) {
  background: var(--field);
}
</style>

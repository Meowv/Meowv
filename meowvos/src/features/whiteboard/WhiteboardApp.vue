<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref, watch, shallowRef, onBeforeUnmount } from 'vue';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { documentStore, type LocalDocument } from '@/core/files/documentStore';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download } from '@/shared/documents/export';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import { emptyScene, readScene, type BoardWindow, type BoardRuntime } from './scene';
const props = defineProps<EditorProps>();
const asBlob = async (scene: string) =>
  new Blob([scene], { type: 'application/vnd.excalidraw+json' });
const docs = useDocuments(props, 'whiteboard', 'excalidraw', readScene, asBlob);
const { active, current, scope } = docs;
const libraryStore = scope ? documentStore<string>(scope, 'whiteboard-library') : null;
let library: LocalDocument<string> = {
  id: 'library',
  title: defaultT('whiteboard.library'),
  revision: '',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  content: '',
};
let writes = Promise.resolve(libraryStore?.read('library'))
  .then((doc) => {
    if (doc) library = doc;
  })
  .catch(() => warn(defaultT('whiteboard.readError')));
const theme = useAppearance(),
  runtime = shallowRef<BoardRuntime>(),
  picker = ref<HTMLInputElement>();
const loading = ref(true),
  problem = ref(''),
  invalid = docs.blocked;
let generation = 0;
function dispose() {
  generation++;
  invalid.value = false;
  runtime.value?.dispose();
  runtime.value = undefined;
  loading.value = true;
  problem.value = '';
}
// 无法保存的操作需要留在画布中供用户撤销，最小化时不可丢弃。
const mounted = computed(() => active.value || invalid.value);
watch([mounted, docs.activation], dispose, { flush: 'sync' });
onBeforeUnmount(dispose);
watch(theme, (t) => runtime.value?.theme(t));
const close = props.files.canClose!;
props.files.canClose = async () => {
  await writes;
  return await close();
};
async function load(event: Event) {
  const win = (event.target as HTMLIFrameElement).contentWindow as BoardWindow;
  const mark = generation;
  try {
    await writes;
    if (mark !== generation || !current.value) return;
    if (!win.mountBoard) throw new Error();
    const board = await win.mountBoard({
      active: () => mark === generation,
      open: () => {
        if (mark === generation) void props.files.pick();
      },
      drop: (event) => {
        if (mark === generation) props.files.drop(event);
      },
      scene: current.value.content,
      theme: theme.value,
      library: library.content,
      change(scene) {
        if (mark === generation) {
          invalid.value = false;
          problem.value = '';
          docs.change(scene);
        }
      },
      save(as) {
        if (mark === generation) void docs.save(as);
      },
      ready() {
        if (mark === generation) loading.value = false;
      },
      warning() {
        if (mark === generation) {
          invalid.value = true;
          problem.value = defaultT('whiteboard.invalid');
        }
      },
      updateLibrary(json) {
        if (mark !== generation || !libraryStore || library.content === json) return;
        library.content = json;
        writes = writes
          .then(async () => {
            const info = await libraryStore.write({ ...library, content: json });
            Object.assign(library, info);
          })
          .catch(() => warn(defaultT('whiteboard.libraryError')));
      },
    });
    if (mark !== generation) board.dispose();
    else {
      runtime.value = board;
      board.theme(theme.value);
    }
  } catch {
    if (mark === generation) {
      problem.value = defaultT('whiteboard.loadError');
      loading.value = false;
    }
  }
}
async function importLibrary() {
  const el = picker.value,
    file = el?.files?.[0];
  if (!el || !file) return;
  el.value = '';
  try {
    await runtime.value?.importLibrary(file);
  } catch {
    warn(defaultT('whiteboard.importError'));
  }
}
async function output(e: Event) {
  const el = e.target as HTMLSelectElement,
    format = el.value,
    doc = current.value,
    mark = generation;
  el.value = '';
  if (!doc || !format || !runtime.value) return;
  try {
    if (format === 'excalidrawlib') {
      if (!library.content) throw new Error();
      download(
        new Blob([library.content], { type: 'application/json' }),
        defaultT('whiteboard.libraryFile'),
      );
      return;
    }
    const blob = ['excalidraw', 'json'].includes(format)
      ? await asBlob(doc.content)
      : await runtime.value.image(format);
    if (mark === generation) download(blob, doc.title + '.' + format);
  } catch {
    warn(defaultT('whiteboard.exportError'));
  }
}
</script>
<template>
  <DocumentWindow
    :name="defaultT('whiteboard.title')"
    icon="whiteboard"
    :docs="docs"
    :files="files"
    @create="docs.add(emptyScene, defaultT('whiteboard.untitled'))"
  >
    <template #intro>{{ defaultT('whiteboard.intro') }}</template>
    <template #export
      ><input hidden ref="picker" type="file" accept=".excalidrawlib" @change="importLibrary" />
      <button :disabled="!runtime" @click="picker?.click()">
        {{ defaultT('whiteboard.importLibrary') }}
      </button>
      <select
        :aria-label="defaultT('documents.export')"
        @change="output"
        :disabled="!runtime || invalid"
      >
        <option value="">{{ defaultT('documents.export') }}</option>
        <option
          v-for="f in ['excalidraw', 'json', 'png', 'svg', 'excalidrawlib']"
          :key="f"
          :value="f"
        >
          {{ f === 'excalidrawlib' ? defaultT('whiteboard.library') : f.toUpperCase() }}
        </option>
      </select></template
    >
    <p v-if="problem || loading">{{ problem || defaultT('whiteboard.loading') }}</p>
    <iframe
      v-if="mounted"
      :key="docs.activation.value"
      :title="defaultT('whiteboard.canvas')"
      src="/src/features/whiteboard/frame.html"
      @load="load"
    />
  </DocumentWindow>
</template>
<style scoped>
iframe {
  flex: 1;
  min-height: 0;
  width: 100%;
  border: 0;
}
p {
  padding: 8px 12px;
  text-align: center;
  color: var(--text-muted);
}
</style>

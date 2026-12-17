<script setup lang="ts">
import AppContentState from '@/shared/ui/AppContentState.vue';
import { defaultT } from '@/i18n';
import { computed, ref, watch, shallowRef, onBeforeUnmount } from 'vue';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download, canvasFile, checkPixels } from '@/shared/documents/export';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import SplitView from '@/shared/documents/SplitView.vue';
import {
  mapAssets,
  MAX_MIND_BYTES,
  readMind,
  writeMind,
  checkOutline,
  validateTree,
  type MapContent,
} from './documents';
import { mindToMarkdown, markdownToMind, textOutlineToMind } from './conversion';
import { DEFAULT_MIND_SETTINGS, type MindDirection, type MindThemeId } from './types';
import { MIND_THEME_OPTIONS, getTheme, getMindAccent } from './theme';
import type { VisualMindEditorAdapter } from './adapters/VisualMindEditorAdapter';
import { MarkmapAdapter } from './adapters/MarkmapAdapter';
const props = defineProps<EditorProps>();
const docs = useDocuments(props, 'mind', 'mind', readMind, writeMind, 0, mapAssets);
const { current, active } = docs;
const picture = ref<HTMLInputElement>();
const host = ref<HTMLElement>(),
  svg = ref<SVGSVGElement>(),
  picker = ref<HTMLInputElement>();
const theme = useAppearance(),
  visual = shallowRef<VisualMindEditorAdapter>(),
  outline = new MarkmapAdapter();
const data = computed(() => current.value?.content);
const options = computed(() => data.value?.settings ?? DEFAULT_MIND_SETTINGS);
const control = computed(() => (data.value?.type === 'visual' ? visual.value : outline));
const selected = ref(''),
  error = ref(''),
  ready = ref(false),
  loading = ref(false),
  loadFailed = ref(false),
  loadAttempt = ref(0);
const rootSelected = computed(
  () => data.value?.type === 'visual' && selected.value === data.value.visualData.nodeData.id,
);
let disposed = false;
let preparedOutline = '';
onBeforeUnmount(() => (disposed = true));
function create(md = false) {
  const settings = { ...DEFAULT_MIND_SETTINGS };
  void docs.add(
    md
      ? { type: 'markdown', markdown: defaultT('mind.sample'), settings }
      : { type: 'visual', visualData: markdownToMind('', defaultT('mind.root')), settings },
    md ? defaultT('mind.untitledOutline') : defaultT('mind.untitled'),
  );
}
const keepVisual = computed(() => active.value || docs.blocked.value);
watch(
  [keepVisual, host, docs.activation, loadAttempt],
  async (_, __, cleanup) => {
    const el = host.value,
      doc = data.value;
    if (!el || doc?.type !== 'visual' || !keepVisual.value) return;
    let stale = false;
    cleanup(() => {
      stale = true;
      visual.value?.dispose();
      visual.value = undefined;
      selected.value = '';
      ready.value = false;
    });
    ready.value = false;
    loading.value = true;
    loadFailed.value = false;
    error.value = '';
    try {
      const { VisualMindEditorAdapter } = await import('./adapters/VisualMindEditorAdapter');
      if (stale) return;
      const runtime = (visual.value = new VisualMindEditorAdapter());
      runtime.mount(
        el,
        structuredClone(validateTree(doc.visualData)),
        options.value.direction,
        getTheme(options.value.themeId, theme.value),
        {
          onSelect: (node) => {
            selected.value = node?.id ?? '';
          },
          onChange: () => {
            if (stale || data.value?.type !== 'visual') return;
            const next = runtime.getData();
            if (next) {
              try {
                validateTree(next);
                docs.blocked.value = false;
                docs.change({ ...data.value, visualData: next });
                error.value = '';
              } catch {
                docs.blocked.value = true;
                error.value = defaultT('mind.invalidNode');
              }
            }
          },
        },
      );
      runtime.center();
      ready.value = true;
    } catch {
      if (!stale) {
        visual.value?.dispose();
        visual.value = undefined;
        selected.value = '';
        loadFailed.value = true;
        error.value = defaultT('mind.loadError');
      }
    } finally {
      if (!stale) loading.value = false;
    }
  },
  { flush: 'post' },
);
watch([theme, options], () => {
  visual.value?.setTheme(getTheme(options.value.themeId, theme.value));
  visual.value?.setDirection(options.value.direction);
});
watch(
  [
    active,
    svg,
    docs.activation,
    loadAttempt,
    () => (data.value?.type === 'markdown' ? data.value.markdown : null),
    theme,
    options,
  ],
  (_, __, cleanup) => {
    const el = svg.value,
      doc = data.value;
    if (!el || doc?.type !== 'markdown' || !active.value) return;
    let stale = false;
    const attempt = `${docs.activation.value}:${loadAttempt.value}`;
    ready.value = false;
    // 已初始化的大纲只更新预览，不因逐字重新渲染挤动源码区域。
    loading.value = preparedOutline !== attempt;
    loadFailed.value = false;
    error.value = '';
    const timer = setTimeout(async () => {
      try {
        try {
          checkOutline(doc.markdown);
        } catch {
          if (!stale) error.value = defaultT('mind.invalidOutline');
          return;
        }
        await outline.mount(el, doc.markdown, getMindAccent(doc.settings.themeId, theme.value));
        if (!stale) {
          preparedOutline = attempt;
          ready.value = true;
        }
      } catch {
        if (!stale) {
          loadFailed.value = true;
          error.value = defaultT('mind.previewLoadError');
        }
      } finally {
        if (!stale) loading.value = false;
      }
    }, 200);
    cleanup(() => {
      stale = true;
      clearTimeout(timer);
      outline.dispose();
      el.replaceChildren();
      ready.value = false;
    });
  },
  { flush: 'post' },
);
function update(settings: Partial<{ themeId: MindThemeId; direction: MindDirection }>) {
  if (data.value) docs.change({ ...data.value, settings: { ...options.value, ...settings } });
}
function convert() {
  const doc = current.value;
  if (!doc || docs.blocked.value) return;
  const map = doc.content;
  if (
    !confirm(
      map.type === 'visual' ? defaultT('mind.confirmOutline') : defaultT('mind.confirmVisual'),
    )
  )
    return;
  try {
    const settings = { ...map.settings };
    const next: MapContent =
      map.type === 'visual'
        ? { type: 'markdown', markdown: mindToMarkdown(map.visualData), settings }
        : {
            type: 'visual',
            visualData: validateTree(markdownToMind(map.markdown, doc.title)),
            settings,
          };
    void docs.add(next, defaultT('documents.copyTitle', { title: doc.title }));
  } catch {
    warn(defaultT('mind.convertError'));
  }
}
async function addPicture() {
  const el = picture.value,
    file = el?.files?.[0],
    runtime = visual.value,
    node = selected.value;
  if (!file || !el || !runtime || !node) return;
  el.value = '';
  try {
    if (file.size > 2 * 1024 ** 2 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error();
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    checkPixels(width, height);
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    if (runtime !== visual.value || node !== selected.value) return;
    const ratio = Math.min(1, 240 / width, 180 / height);
    await runtime.updateSelected({
      image: {
        url,
        width: Math.max(1, Math.round(width * ratio)),
        height: Math.max(1, Math.round(height * ratio)),
        fit: 'contain',
      },
    });
  } catch {
    warn(defaultT('mind.imageLimit'));
  }
}
async function importFile() {
  const el = picker.value,
    file = el?.files?.[0];
  if (!el || !file) return;
  el.value = '';
  await importDocument(file);
}
function dropJson(event: DragEvent) {
  if (event.defaultPrevented || !props.visible) return;
  const files = event.dataTransfer?.files;
  const file = files?.[0];
  if (files?.length !== 1 || !file || !/\.json$/i.test(file.name)) return;
  // 只处理导图窗口收到的一个 JSON，沿用专用导入，不改变全局文件关联或写回源文件。
  event.preventDefault();
  event.stopPropagation();
  void importDocument(file);
}
async function importDocument(file: File) {
  try {
    if (file.size > MAX_MIND_BYTES) throw new Error();
    const title = file.name.replace(/\.[^.]+$/, '');
    const doc: MapContent = /\.txt$/i.test(file.name)
      ? {
          type: 'visual',
          visualData: validateTree(textOutlineToMind(await file.text(), title)),
          settings: { ...DEFAULT_MIND_SETTINGS },
        }
      : await readMind(file);
    if (!disposed) await docs.add(doc, title);
  } catch {
    warn(defaultT('mind.importError'));
  }
}
const exporting = ref(false);
const needsCanvas = (format: string) => ['svg', 'png', 'jpg', 'webp'].includes(format);
async function output(event: Event) {
  const el = event.target as HTMLSelectElement,
    format = el.value,
    doc = current.value;
  el.value = '';
  if (
    !doc ||
    !format ||
    docs.blocked.value ||
    exporting.value ||
    (needsCanvas(format) && !ready.value)
  )
    return;
  const activation = docs.activation.value;
  exporting.value = true;
  const map = doc.content;
  let blob: Blob;
  try {
    if (['mind', 'json'].includes(format)) blob = await writeMind(map, doc, format);
    else if (format === 'md') {
      if (map.type === 'visual' && !confirm(defaultT('mind.confirmMarkdown'))) return;
      blob = new Blob([map.type === 'visual' ? mindToMarkdown(map.visualData) : map.markdown], {
        type: 'text/markdown',
      });
    } else {
      const target = host.value ?? svg.value?.parentElement;
      if (!target || !target.clientWidth || !ready.value) throw new Error();
      checkPixels(target.clientWidth, target.clientHeight, 2);
      const { snapdom } = await import('@zumer/snapdom');
      if (disposed || docs.activation.value !== activation || !current.value || !active.value)
        return;
      await control.value?.fit();
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      if (
        disposed ||
        docs.activation.value !== activation ||
        !current.value ||
        !active.value ||
        !ready.value
      )
        return;
      target.classList.add('mind-exporting');
      const shot = await snapdom(target, {
        scale: 2,
        backgroundColor: theme.value === 'dark' ? '#171b22' : '#f8fafc',
      }).finally(() => target.classList.remove('mind-exporting'));
      blob =
        format === 'svg'
          ? await shot.toBlob({ type: 'svg' })
          : await canvasFile(await shot.toCanvas(), format);
    }
    if (!disposed && docs.activation.value === activation && current.value)
      download(blob, doc.title + '.' + format);
  } catch {
    warn(defaultT('mind.exportError'));
  } finally {
    exporting.value = false;
  }
}
</script>
<template>
  <DocumentWindow
    :name="defaultT('mind.title')"
    icon="mind"
    :docs="docs"
    :files="files"
    @create="create()"
    @drop.capture="dropJson"
  >
    <template #open
      ><button @click="create(true)">{{ defaultT('mind.createOutline') }}</button
      ><button @click="picker?.click()">{{ defaultT('mind.import') }}</button
      ><input hidden ref="picker" type="file" accept=".md,.txt,.json,.mind" @change="importFile"
    /></template>
    <template #intro>{{ defaultT('mind.intro') }}</template>
    <template #export
      ><select
        :aria-label="defaultT('documents.export')"
        :disabled="exporting || docs.blocked.value"
        @change="output"
      >
        <option value="">{{ defaultT('documents.export') }}</option>
        <option
          v-for="f of ['mind', 'json', 'md', 'svg', 'png', 'jpg', 'webp']"
          :key="f"
          :value="f"
          :disabled="needsCanvas(f) && !ready"
        >
          {{ f.toUpperCase() }}
        </option>
      </select></template
    >
    <template #default v-if="data">
      <div class="doc-tools">
        <template v-if="data.type === 'visual'">
          <button
            :disabled="!ready"
            :title="rootSelected ? defaultT('mind.rootAddHint') : undefined"
            @click="visual?.addChild()"
          >
            {{ defaultT(rootSelected ? 'mind.branch' : 'mind.child') }}
          </button>
          <button :disabled="!ready || !selected || rootSelected" @click="visual?.addSibling()">
            {{ defaultT('mind.sibling') }}
          </button>
          <button
            :disabled="!ready || !selected || rootSelected"
            @click="visual?.removeNode(selected)"
          >
            {{ defaultT('mind.deleteNode') }}
          </button>
          <button :disabled="!ready || !selected" @click="picture?.click()">
            {{ defaultT('documents.image') }}</button><input
            hidden
            ref="picture"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            @change="addPicture"
          /><button :disabled="!ready" @click="visual?.undo()">
            {{ defaultT('documents.undo') }}</button
          ><button :disabled="!ready" @click="visual?.redo()">
            {{ defaultT('documents.redo') }}
          </button>
          <select
            :aria-label="defaultT('mind.layout')"
            :value="options.direction"
            @change="
              update({ direction: ($event.target as HTMLSelectElement).value as MindDirection })
            "
          >
            <option value="both">{{ defaultT('mind.both') }}</option>
            <option value="left">{{ defaultT('mind.left') }}</option>
            <option value="right">{{ defaultT('mind.right') }}</option>
            <option value="down">{{ defaultT('mind.down') }}</option>
          </select>
        </template>
        <select
          :aria-label="defaultT('mind.theme')"
          :value="options.themeId"
          @change="update({ themeId: ($event.target as HTMLSelectElement).value as MindThemeId })"
        >
          <option v-for="t of MIND_THEME_OPTIONS" :key="t.id" :value="t.id">{{ t.label }}</option>
        </select>
        <button @click="convert">
          {{ data.type === 'visual' ? defaultT('mind.toOutline') : defaultT('mind.toVisual') }}
        </button>
        <span style="flex: 1" /><button :disabled="!ready" @click="control?.zoomOut()">
          {{ defaultT('documents.zoomOut') }}</button
        ><button :disabled="!ready" @click="control?.zoomIn()">
          {{ defaultT('documents.zoomIn') }}</button
        ><button :disabled="!ready" @click="control?.fit()">{{ defaultT('documents.fit') }}</button>
      </div>
      <AppContentState
        v-if="loading"
        kind="loading"
        layout="inline"
        :label="defaultT('documents.loadingEditor')"
      />
      <AppContentState
        v-else-if="error"
        kind="error"
        layout="inline"
        :label="error"
        :detail="loadFailed ? defaultT('documents.retryEditorHint') : undefined"
        :action-label="loadFailed ? defaultT('documents.retryEditor') : undefined"
        @action="loadAttempt++"
      />
      <div
        v-if="data.type === 'visual'"
        class="mind-host"
        ref="host"
        @keydown.stop
        @paste.stop
        @drop.stop.prevent
      />
      <SplitView v-else>
        <template #source>
          <textarea
            :aria-label="defaultT('mind.outline')"
            :value="data.markdown"
            maxlength="200000"
            @input="
              docs.change({ ...data, markdown: ($event.target as HTMLTextAreaElement).value })
            "
          />
        </template>
        <svg
          ref="svg"
          class="markmap"
          :aria-busy="(!ready && !error) || undefined"
          @click.capture="($event.target as Element).closest('a') && $event.preventDefault()"
        />
      </SplitView>
    </template>
  </DocumentWindow>
</template>
<style scoped>
.mind-host {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  isolation: isolate;
}
.mind-host :deep(.mind-node-selected) {
  outline: 2px solid var(--accent-color);
  outline-offset: 3px;
}
.mind-host.mind-exporting :deep(:is(.mind-node-selected, .selected)) {
  outline: none;
}
.markmap,
textarea {
  display: block;
  width: 100%;
  height: 100%;
  color: var(--text);
  --markmap-text-color: var(--text);
}
textarea {
  padding: 18px;
  resize: none;
  user-select: text;
  font:
    14px/1.8 ui-monospace,
    monospace;
}
</style>

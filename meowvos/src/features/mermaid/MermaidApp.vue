<script setup lang="ts">
import { defaultT } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { ref, computed, watch, shallowRef, nextTick, onBeforeUnmount } from 'vue';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import SplitView from '@/shared/documents/SplitView.vue';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download, exportSvg } from '@/shared/documents/export';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import { renderDiagram } from '@/core/mermaid/render';
import {
  diagramError,
  readDiagram,
  writeDiagram,
  safeConfig,
  type Diagram,
} from './services/documents';
import { renderConfigForTheme, MERMAID_THEME_OPTIONS } from './services/config';
import { MERMAID_EXAMPLES } from './examples';
import { MermaidEditingSession } from './visual/MermaidEditingSession';
defineOptions({ inheritAttrs: false });
const props = defineProps<EditorProps>();
const docs = useDocuments(props, 'mermaid', 'mmd', readDiagram, writeDiagram, 10);
const { current, active } = docs;
const theme = useAppearance();
const splitView = ref<InstanceType<typeof SplitView>>();
const src = ref<HTMLElement>(),
  canvas = ref<HTMLElement>();
type Panel = 'templates' | 'config' | 'history';
const panel = ref<Panel | ''>(''),
  grid = ref(true),
  scale = ref(1),
  background = ref(''),
  ratio = ref(2);
const error = ref(''),
  emptyPreview = ref(false),
  hasPreview = ref(false),
  waiting = ref(false),
  loading = ref(false),
  loadFailed = ref(false),
  loadAttempt = ref(0),
  editable = ref(false),
  action = ref(''),
  connectable = ref(false),
  connecting = ref(false);
const session = shallowRef<MermaidEditingSession>();
let editor: ReturnType<typeof import('./monaco').createEditor> | undefined;
const configText = computed(() => current.value?.content.configText ?? '{}');
const config = computed(() => {
  try {
    return renderConfigForTheme(safeConfig(configText.value), theme.value);
  } catch {
    return null;
  }
});
const choice = ref(0),
  sample = ref(''),
  example = computed(() => MERMAID_EXAMPLES[choice.value]);
const line = ref(0);
const flowWindow = ref<HTMLElement>();
const sheet = ref<HTMLElement>();
const configTrigger = ref<HTMLButtonElement>();
let trigger: HTMLElement | undefined;
let returnTarget: HTMLElement | undefined;

function openPanel(next: Panel, event?: MouseEvent) {
  const candidate = event?.currentTarget ?? document.activeElement;
  trigger =
    candidate instanceof HTMLElement && flowWindow.value?.contains(candidate)
      ? candidate
      : next === 'config'
        ? configTrigger.value
        : undefined;
  panel.value = next;
}
function closePanel() {
  returnTarget = trigger;
  trigger = undefined;
  panel.value = '';
}
function onPanelEscape(event: KeyboardEvent) {
  if (!panel.value || !isPopupEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  closePanel();
}
watch(
  panel,
  (open) => {
    const focus = open
      ? sheet.value?.querySelector<HTMLElement>('[data-panel-focus]')
      : returnTarget;
    returnTarget = undefined;
    if (props.visible && focus && !focus.closest('[inert]')) restorePopupFocus(focus);
  },
  { flush: 'post' },
);

watch([choice, panel, theme, () => props.visible], async (_, __, cleanup) => {
  sample.value = '';
  if (panel.value !== 'templates' || !props.visible) return;
  let stale = false;
  cleanup(() => (stale = true));
  const item = example.value;
  try {
    const svg = await renderDiagram(
      item.source,
      renderConfigForTheme(item.config ?? {}, theme.value),
    );
    if (!stale) sample.value = svg;
  } catch {
    if (!stale) sample.value = defaultT('mermaid.unsafe');
  }
});
function create(source = '', configText = '{}', title = defaultT('mermaid.untitled')) {
  if (panel.value) closePanel();
  void docs.add({ source, configText }, title);
}
function chooseTheme(event: Event) {
  const doc = current.value;
  if (!doc) return;
  try {
    docs.change({
      ...doc.content,
      configText: JSON.stringify(
        { ...safeConfig(configText.value), theme: (event.target as HTMLSelectElement).value },
        null,
        2,
      ),
    });
  } catch {
    warn(defaultT('mermaid.fixConfig'));
  }
}
async function locate() {
  const target = editor;
  const targetLine = line.value;
  if (!target || !targetLine || !active.value) return;

  splitView.value?.showSource();
  await nextTick();
  if (
    target !== editor ||
    !active.value ||
    targetLine !== line.value ||
    !src.value?.clientWidth ||
    !src.value.clientHeight
  )
    return;

  target.layout();
  target.setPosition({ lineNumber: targetLine, column: 1 });
  target.revealLineInCenter(targetLine);
  target.focus();
}
function restore(entry: Diagram) {
  if (!current.value) return;
  create(
    entry.source,
    entry.configText,
    defaultT('mermaid.historyCopy', { title: current.value.title }),
  );
}
watch(
  [docs.activation, active, src, canvas, theme, loadAttempt],
  async (_, __, cleanup) => {
    const doc = current.value,
      host = src.value,
      target = canvas.value;
    if (!doc || !active.value || !host || !target) return;
    let stale = false;
    const id = doc.id;
    loading.value = true;
    loadFailed.value = false;
    waiting.value = true;
    error.value = '';
    emptyPreview.value = false;
    hasPreview.value = false;
    line.value = 0;
    editable.value = false;
    action.value = '';
    connectable.value = false;
    connecting.value = false;
    const discard = () => {
      stale = true;
      session.value?.dispose();
      session.value = undefined;
      editor?.dispose();
      editor = undefined;
      host.replaceChildren();
      target.replaceChildren();
    };
    cleanup(discard);
    try {
      const { createEditor } = await import('./monaco');
      if (stale) return;
      editor = createEditor(host, doc.content.source, theme.value === 'dark');
      editor.updateOptions({ readOnly: true });
      const runtime = new MermaidEditingSession({
        code: doc.content.source,
        config: config.value ?? {},
        container: target,
        monacoEditor: editor,
        onRollback: () => warn(defaultT('mermaid.rollback')),
        onCodeChange(source) {
          if (stale || current.value?.id !== id) return;
          if (source.length > 200000) {
            runtime.undo();
            warn(defaultT('mermaid.tooLong'));
            return;
          }
          waiting.value = true;
          docs.change({ source, configText: configText.value });
        },
        onRender(result) {
          if (stale || current.value?.id !== id) return;
          waiting.value = false;
          editable.value = runtime.editable;
          connectable.value = runtime.connectable;
          if (!connectable.value && connecting.value) {
            connecting.value = false;
            runtime.setTool('select');
          }
          action.value = runtime.addAction?.label ?? '';
          emptyPreview.value = result.empty;
          if (result.empty) hasPreview.value = false;
          else if (result.ok && config.value) hasPreview.value = true;
          if (result.ok || result.empty) {
            error.value = '';
            line.value = 0;
          } else {
            const problem = diagramError(result.error, editor?.getModel()?.getLineCount() ?? 1);
            error.value = problem.message;
            line.value = problem.line;
          }
        },
        onViewportScale(n) {
          if (!stale) scale.value = n;
        },
      });
      session.value = runtime;
      await runtime.mount();
      if (!stale) editor?.updateOptions({ readOnly: false });
      if (!stale && !doc.content.source.trim()) await runtime.render();
      if (!stale) loading.value = false;
    } catch {
      if (!stale) {
        discard();
        hasPreview.value = false;
        waiting.value = false;
        loading.value = false;
        loadFailed.value = true;
      }
    }
  },
  { flush: 'post' },
);
watch(config, (value, _, cleanup) => {
  const runtime = session.value;
  if (!value || !runtime) return;
  waiting.value = true;
  const timer = setTimeout(() => {
    if (session.value === runtime) runtime.setConfig(value);
  }, 250);
  cleanup(() => clearTimeout(timer));
});
const valid = computed(
  () =>
    !!config.value &&
    !loading.value &&
    !loadFailed.value &&
    hasPreview.value &&
    !error.value &&
    !emptyPreview.value &&
    !waiting.value &&
    !!current.value?.content.source.trim(),
);
let job = 0;
const exporting = ref(false);
function cancel() {
  job++;
  exporting.value = false;
}
onBeforeUnmount(cancel);
watch([active, docs.activation], cancel);
async function output(e: Event) {
  const el = e.target as HTMLSelectElement,
    format = el.value,
    doc = current.value;
  el.value = '';
  if (!format || !doc || !config.value || !valid.value) return;
  const mark = ++job;
  exporting.value = true;
  try {
    const blob = ['md', 'mmd', 'json'].includes(format)
      ? await writeDiagram(doc.content, doc, format)
      : await exportSvg(
          await renderDiagram(doc.content.source, config.value),
          format,
          ratio.value,
          background.value,
        );
    if (job === mark)
      download(blob, doc.title + (format === 'json' ? '.mermaid.json' : '.' + format));
  } catch {
    if (job === mark) warn(defaultT('mermaid.exportError'));
  } finally {
    if (mark === job) exporting.value = false;
  }
}
</script>
<template>
  <div ref="flowWindow" class="flow-window" @keydown.esc="onPanelEscape">
    <DocumentWindow
      :name="defaultT('mermaid.title')"
      icon="mermaid"
      :docs="docs"
      :files="files"
      @create="create()"
    >
      <template #open
        ><button
          class="template"
          :aria-expanded="panel === 'templates'"
          @click="panel === 'templates' ? closePanel() : openPanel('templates', $event)"
        >
          {{ defaultT('mermaid.templates') }}
        </button></template
      >
      <template #intro>{{ defaultT('mermaid.intro') }}</template>
      <template #export>
        <button v-if="exporting" @click="cancel">{{ defaultT('mermaid.cancelExport') }}</button>
        <select
          v-else
          :aria-label="defaultT('documents.export')"
          :disabled="!valid"
          @change="output"
        >
          <option value="">{{ defaultT('documents.export') }}</option>
          <option
            v-for="f of ['svg', 'png', 'jpg', 'webp', 'pdf', 'mmd', 'md', 'json']"
            :key="f"
            :value="f"
          >
            {{ f.toUpperCase() }}
          </option>
        </select>
      </template>
      <template v-if="current" #default>
        <div class="doc-tools mermaid-toolbar">
          <button :disabled="loading || loadFailed" @click="session?.undo()">
            {{ defaultT('documents.undo') }}</button><button
            :disabled="loading || loadFailed"
            @click="session?.redo()"
          >
            {{ defaultT('documents.redo') }}
          </button>
          <button v-if="action" :disabled="!editable || !valid" @click="session?.addEntity()">
            {{ action }}
          </button>
          <button
            v-if="connectable"
            :aria-pressed="connecting"
            :disabled="!valid"
            @click="
              connecting = !connecting;
              session?.setTool(connecting ? 'connect' : 'select');
            "
          >
            {{ defaultT('mermaid.connect') }}
          </button>
          <small v-if="valid && !editable">{{ defaultT('mermaid.sourceOnly') }}</small>
          <select
            :aria-label="defaultT('mermaid.theme')"
            :value="config?.theme"
            @change="chooseTheme"
          >
            <option v-for="t in MERMAID_THEME_OPTIONS" :value="t.value" :key="t.value">
              {{ t.label }}
            </option>
          </select>
          <button
            ref="configTrigger"
            :aria-expanded="panel === 'config'"
            @click="openPanel('config', $event)"
          >
            {{ defaultT('mermaid.config') }}</button><button
            :aria-expanded="panel === 'history'"
            @click="openPanel('history', $event)"
          >
            {{ defaultT('mermaid.history') }}
          </button>
          <span style="flex: 1" /><button :aria-pressed="grid" @click="grid = !grid">
            {{ defaultT('mermaid.grid') }}
          </button>
          <button :disabled="!valid" @click="session?.zoomBy(0.85)">−</button
          >{{ Math.round(scale * 100) }}%<button :disabled="!valid" @click="session?.zoomBy(1.18)">
            ＋</button
          ><button :disabled="!valid" @click="session?.fitView()">
            {{ defaultT('documents.fit') }}
          </button>
        </div>
        <SplitView ref="splitView"
          ><template #source><div class="host" ref="src" /></template>
          <div
            class="host diagram"
            :class="{ grid, 'diagram-no-preview': !hasPreview }"
            ref="canvas"
            :inert="loading || loadFailed || !hasPreview || !!error || emptyPreview || !config"
            :aria-busy="loading || waiting || undefined"
          />
        </SplitView>
        <AppContentState
          v-if="loading"
          class="flow-state"
          kind="loading"
          layout="inline"
          :label="defaultT('documents.loadingEditor')"
        />
        <AppContentState
          v-else-if="loadFailed"
          class="flow-state"
          kind="error"
          layout="inline"
          :label="defaultT('mermaid.loadError')"
          :detail="defaultT('documents.retryEditorHint')"
          :action-label="defaultT('documents.retryEditor')"
          @action="loadAttempt++"
        />
        <AppContentState
          v-else-if="!config || error"
          class="flow-state"
          kind="error"
          layout="inline"
          :label="
            defaultT('mermaid.paused', {
              reason: config ? error : defaultT('mermaid.invalidConfig'),
            })
          "
          :detail="hasPreview ? defaultT('mermaid.lastValidPreview') : undefined"
          :action-label="
            !config ? defaultT('mermaid.config') : line ? defaultT('mermaid.locate') : undefined
          "
          @action="!config ? openPanel('config') : locate()"
        />
        <AppContentState
          v-else-if="emptyPreview"
          class="flow-state"
          kind="empty"
          layout="inline"
          :label="defaultT('mermaid.input')"
        />
      </template>
    </DocumentWindow>
    <div
      v-if="panel"
      ref="sheet"
      class="sheet"
      role="region"
      :aria-label="defaultT('mermaid.' + panel)"
    >
      <div>
        <b>{{ defaultT('mermaid.' + panel) }}</b><button @click="closePanel">
          {{ defaultT('common.close') }}
        </button>
      </div>
      <template v-if="panel === 'templates'">
        <select v-model="choice" :aria-label="defaultT('mermaid.pickTemplate')" data-panel-focus>
          <option v-for="(ex, i) in MERMAID_EXAMPLES" :key="ex.id" :value="i">
            {{ ex.category }} · {{ ex.title }}
          </option>
        </select>
        <div class="sample" v-html="sample || defaultT('mermaid.rendering')" />
        <button
          :disabled="!sample.startsWith('<svg')"
          @click="
            create(
              example.source,
              example.configText ?? JSON.stringify(example.config ?? {}, null, 2),
              example.title,
            )
          "
        >
          {{ defaultT('mermaid.fromTemplate') }}
        </button>
      </template>
      <template v-else-if="current && panel === 'config'">
        <label
          >{{ defaultT('mermaid.scale') }}
          <select v-model="ratio">
            <option v-for="n in [1, 2, 3]" :key="n" :value="n">{{ n }}×</option>
          </select></label
        >
        <label
          >{{ defaultT('mermaid.background') }}
          <select v-model="background">
            <option value="">{{ defaultT('mermaid.transparent') }}</option>
            <option value="#fff">{{ defaultT('mermaid.white') }}</option>
            <option value="#1b202b">{{ defaultT('documents.dark') }}</option>
          </select></label
        >
        <label>{{ defaultT('mermaid.configLabel') }}</label><textarea
          :value="configText"
          data-panel-focus
          maxlength="120000"
          @input="
            docs.change({
              ...current.content,
              configText: ($event.target as HTMLTextAreaElement).value,
            })
          "
        />
      </template>
      <template v-else-if="current"
        ><button data-panel-focus @click="docs.checkpoint">
          {{ defaultT('mermaid.checkpoint') }}
        </button>
        <button v-for="(point, i) of current.history" :key="i" @click="restore(point)">
          {{ defaultT('mermaid.restore', { source: point.source.slice(0, 38) }) }}
        </button></template
      >
    </div>
  </div>
</template>
<style scoped>
.flow-window {
  position: relative;
  height: 100%;
}
.host {
  height: 100%;
  width: 100%;
  position: relative;
  overflow: hidden;
}
.diagram {
  --mermaid-accent: var(--meowv-os-accent);
  --mw-editor-bg: var(--surface);
  --mw-chrome-bg: var(--surface);
  --mw-chrome-fg: var(--text);
  --mw-chrome-border: var(--border);
  touch-action: none;
}
/* 隐藏过期图形，但保留编辑运行时测量容器的尺寸。 */
.diagram-no-preview :deep(*) {
  visibility: hidden;
}
.diagram.grid {
  background-image: radial-gradient(var(--border) 1px, transparent 1px);
  background-size: 18px 18px;
}
.diagram :deep(.mw-error-badge),
.diagram :deep(.mw-zoom-controls) {
  display: none !important;
}
.flow-state {
  max-height: 40%;
  overflow: auto;
}
.sheet {
  position: absolute;
  right: 12px;
  top: 52px;
  bottom: 12px;
  width: min(380px, 95%);
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: 0 10px 36px #0002;
  display: flex;
  flex-direction: column;
  padding: 15px;
  gap: 12px;
  overflow: auto;
  z-index: 4;
  border-radius: 14px;
  font-size: 13px;
}
.sheet > div:first-child {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sheet :is(button, select, textarea),
.template {
  background: var(--meowv-os-input-bg);
  border-radius: 7px;
  padding: 7px;
  max-width: 100%;
}
.sample,
textarea {
  flex: 1;
  min-height: 100px;
  user-select: text;
}
.sample {
  display: grid;
  place-items: center;
  overflow: auto;
}
.sample :deep(svg) {
  max-height: 100%;
  max-width: 100%;
}
</style>

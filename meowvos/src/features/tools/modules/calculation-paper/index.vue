<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { UiIcon } from '@/shared/icons';
import { defaultT } from '@/i18n';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import ToolSplitView from '../../components/ToolSplitView.vue';
import { useToolCommands } from '../../session/commands';
import { calculateLine, formatNumber, type LineResult } from './calc';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  shown?: boolean;
  draft: Record<string, string>;
}>();

const t = defaultT;
const STORAGE_KEY = 'meowvos.tools.calculation-paper.draft';
const LEGACY_STORAGE_KEY = 'meowv-studio:preferences:v1:calculation-paper-draft';

function readSavedDraft(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

const savedDraft = readSavedDraft();
const d = props.draft;
const hadSessionDraft = d.text !== undefined;
d.text ??= savedDraft ?? '';

const input = computed({
  get: () => d.text ?? '',
  set: (value: string) => {
    d.text = value;
  },
});
const saveStatus = ref(
  !hadSessionDraft && savedDraft ? t('tools.calculation-paper.statusRestored') : '',
);
const saveError = ref(false);
let ready = false;
let skipNextSave = false;
let saveTimer: number | null = null;

const results = computed<LineResult[]>(() =>
  input.value
    .split(/\r?\n/)
    .map((source, index) => ({ line: index + 1, source, result: calculateLine(source) }))
    .filter((item) => item.source.trim()),
);
const validResults = computed(() => results.value.filter((item) => item.result.valid));
const total = computed(() =>
  validResults.value.reduce((sum, item) => sum + (item.result.valid ? item.result.value : 0), 0),
);

function setSaveStatus(text: string, isError = false): void {
  saveStatus.value = text;
  saveError.value = isError;
}

function saveDraft(): void {
  try {
    if (input.value) localStorage.setItem(STORAGE_KEY, input.value);
    else localStorage.removeItem(STORAGE_KEY);
    setSaveStatus(
      input.value
        ? t('tools.calculation-paper.statusSaved')
        : t('tools.calculation-paper.statusCleared'),
    );
  } catch {
    setSaveStatus(t('tools.calculation-paper.statusSaveFailed'), true);
  }
}

function queueSave(): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  setSaveStatus(t('tools.calculation-paper.statusSaving'));
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    saveDraft();
  }, 250);
}

function clearDraft(): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = null;
  if (input.value) skipNextSave = true;
  input.value = '';
  try {
    localStorage.removeItem(STORAGE_KEY);
    setSaveStatus(t('tools.calculation-paper.statusCleared'));
  } catch {
    setSaveStatus(t('tools.calculation-paper.statusClearFailed'), true);
  }
}

watch(
  input,
  () => {
    if (skipNextSave) {
      skipNextSave = false;
      return;
    }
    if (ready) queueSave();
  },
  { flush: 'post' },
);

const track = useToolCommands(props, () => [
  ['clear', t('tools.calculation-paper.actionClear'), clearDraft, !!input.value, 'edit'],
]);
watch(input, (text) => {
  if (text.trim()) track();
});

onMounted(() => {
  ready = true;
});

onBeforeUnmount(() => {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    saveDraft();
  }
});
</script>

<template>
  <ToolSplitView>
    <section class="tool-card text-area-card calc-card">
      <div class="tool-card-head">
        <span>{{ t('tools.calculation-paper.inputHeading') }}</span>
        <div class="bar calc-head-actions">
          <small :class="{ 'calc-save-error': saveError }" role="status">{{
            saveStatus || t('tools.calculation-paper.lineRule')
          }}</small>
          <button
            type="button"
            :disabled="!input"
            :aria-label="t('tools.calculation-paper.actionClear')"
            :title="t('tools.calculation-paper.actionClear')"
            @click="clearDraft"
          >
            <UiIcon name="delete" :size="18" />
          </button>
        </div>
      </div>
      <textarea
        v-model="input"
        v-reveal-scrollbar
        class="calc-input mono desktop-app-scroll"
        spellcheck="false"
        :placeholder="t('tools.calculation-paper.placeholder')"
        :aria-label="t('tools.calculation-paper.inputAria')"
      ></textarea>
    </section>

    <template #right>
      <section class="tool-card calc-result-card">
        <div class="tool-card-head">
          <span>{{ t('tools.calculation-paper.resultHeading') }}</span>
        </div>
        <div v-if="results.length" class="calc-summary">
          <span>{{ t('tools.calculation-paper.totalLabel') }}</span>
          <strong class="mono">{{ validResults.length ? formatNumber(total) : '—' }}</strong>
        </div>
        <div class="calc-body desktop-app-scroll" v-reveal-scrollbar>
          <ul v-if="results.length" class="calc-results">
            <li v-for="item in results" :key="item.line">
              <div class="calc-meta">
                <span>{{ t('tools.calculation-paper.lineLabel', { line: item.line }) }}</span>
                <small
                  :class="{
                    'is-sum': item.result.valid && item.result.mode === 'sum',
                    'is-error': !item.result.valid,
                  }"
                >
                  {{
                    item.result.valid
                      ? item.result.mode === 'formula'
                        ? t('tools.calculation-paper.modeFormula')
                        : t('tools.calculation-paper.modeSum')
                      : t('tools.calculation-paper.modeInvalid')
                  }}
                </small>
              </div>
              <p :title="item.source">{{ item.source }}</p>
              <strong v-if="item.result.valid" class="mono"
                >= {{ formatNumber(item.result.value) }}</strong
              >
              <em v-else>{{ item.result.error }}</em>
            </li>
          </ul>
          <div v-else class="calc-empty">
            <UiIcon name="calculator" :size="34" />
            <span>{{ t('tools.calculation-paper.emptyResult') }}</span>
          </div>
        </div>
      </section>
    </template>
  </ToolSplitView>
</template>

<style scoped>
.calc-head-actions {
  flex-wrap: nowrap;
  gap: 6px;
}
.calc-head-actions small {
  font-weight: normal;
}
.calc-save-error {
  color: light-dark(#a32b18, #ffab99) !important;
}
.calc-card,
.calc-result-card {
  min-height: 360px;
  gap: 10px;
  overflow: hidden;
}
.calc-card .calc-input {
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px 14px;
  border: 1px solid var(--meowv-os-divider);
  background: var(--surface);
  font-size: var(--text-control-size);
  line-height: 1.7;
  resize: none;
  overflow: hidden auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.calc-card .calc-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent);
}
.calc-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--meowv-os-divider));
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}
.calc-summary span {
  color: var(--accent);
  font-size: var(--text-label-size);
  font-weight: var(--font-weight-semibold);
}
.calc-summary strong {
  color: var(--text);
  font-size: var(--text-title-size, 15px);
  font-weight: 600;
  word-break: break-all;
}
.calc-body {
  flex: 1;
  min-height: 0;
  overflow: hidden auto;
}
.calc-results {
  margin: 0;
  padding: 0;
  list-style: none;
}
.calc-results li {
  padding: 10px 4px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
.calc-results li:last-child {
  border-bottom: 0;
}
.calc-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
.calc-meta > span {
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
}
.calc-meta small {
  padding: 2px 8px;
  border-radius: 10px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  font-size: var(--text-caption-size);
}
.calc-meta small.is-sum {
  color: var(--text-secondary);
  background: var(--meowv-os-hover);
}
.calc-meta small.is-error {
  color: light-dark(#a32b18, #ffab99);
  background: color-mix(in srgb, light-dark(#a32b18, #ffab99) 10%, var(--surface));
}
.calc-results p {
  overflow: hidden;
  margin: 5px 0 3px;
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.calc-results > li > strong {
  color: var(--text);
  font-size: var(--text-body-size);
  font-weight: 600;
  word-break: break-all;
}
.calc-results em {
  color: light-dark(#a32b18, #ffab99);
  font-size: var(--text-caption-size);
  font-style: normal;
}
.calc-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 180px;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  text-align: center;
}
@container (max-width: 600px) {
  .calc-card,
  .calc-result-card {
    min-height: 240px;
  }
}
</style>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import {
  IconArrowsExchange,
  IconBraces,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconColumns,
  IconCopy,
  IconFileText,
  IconListDetails,
  IconSettings,
  IconSparkles,
  IconTrash,
  IconX,
} from '@tabler/icons-vue';
import MonacoDiffEditor from './MonacoDiffEditor.vue';
import ToolActionMenu from '../../components/ToolActionMenu.vue';
import {
  compareJson,
  compareText,
  type DiffRow,
  type StructuralDiffKind,
  type StructuralDifference,
} from './diff';
import { analyzeJson } from '../../shared/json';
import { useToolCommands, useSelectedAction, type Action } from '../../session/commands';
import { useTextImport } from '../../shared/useTextImport';
import { defaultT } from '@/i18n';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  action?: string;
  draft: Record<string, string>;
  incoming?: File;
  shown?: boolean;
}>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();

const t = defaultT;
const d = props.draft;
const PREFS_KEY = 'meowvos.tools.diff.prefs';
const COMPARE_DELAY = 250;
const STATUS_KEY = 'tools-text-diff-status';

const TEXT_EXAMPLE = {
  get original() {
    return defaultT('tools.text-json-diff.originalExample');
  },
  get modified() {
    return defaultT('tools.text-json-diff.modifiedExample');
  },
};

const JSON_EXAMPLE = {
  original: JSON.stringify(
    {
      appConfig: {
        theme: 'light',
        notifications: { email: true, desktop: false },
        security: { twoFactor: false, sessionMinutes: 60 },
        preload: ['editor', 'assets'],
      },
    },
    null,
    2,
  ),
  modified: JSON.stringify(
    {
      appConfig: {
        theme: 'dark',
        notifications: { email: true, desktop: true, sound: false },
        security: { twoFactor: true, sessionMinutes: '30' },
        preload: ['editor', 'workspace', 'assets'],
      },
    },
    null,
    2,
  ),
};

interface DiffEditorHandle {
  reveal(originalLine: number, modifiedLine: number): void;
  focus(): void;
}

const savedPrefs = (() => {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
  } catch {
    return {};
  }
})();

d.text ??= '';
d.right ??= '';
d.jsonLeft ??= '';
d.jsonRight ??= '';
d.mode = d.mode === 'json' || (!d.mode && savedPrefs.mode === 'json') ? 'json' : 'text';
if (!['line', 'word', 'character'].includes(d.granularity)) {
  d.granularity = ['line', 'word', 'character'].includes(savedPrefs.granularity)
    ? savedPrefs.granularity
    : 'line';
}
d.optCase ??= savedPrefs.optCase || '0';
d.optWs ??= savedPrefs.optWs || '0';
d.optBlank ??= savedPrefs.optBlank || '0';
d.sort ??= savedPrefs.sort || '1';
d.view = d.view === 'inline' || (!d.view && savedPrefs.sideBySide === false) ? 'inline' : 'split';

useSelectedAction(props, () => d.mode || 'text');

const leftModel = computed({
  get: () => (d.mode === 'json' ? d.jsonLeft : d.text),
  set: (value: string) => {
    if (d.mode === 'json') d.jsonLeft = value;
    else d.text = value;
  },
});
const rightModel = computed({
  get: () => (d.mode === 'json' ? d.jsonRight : d.right),
  set: (value: string) => {
    if (d.mode === 'json') d.jsonRight = value;
    else d.right = value;
  },
});

const mode = computed({
  get: () => (d.mode === 'json' ? 'json' : 'text'),
  set: (value: 'text' | 'json') => {
    d.mode = value;
    runCompare();
  },
});
const granularity = computed({
  get: () => (d.granularity as 'line' | 'word' | 'character') || 'line',
  set: (value: 'line' | 'word' | 'character') => {
    d.granularity = value;
  },
});
const granularityOptions = computed(() => [
  { value: 'line', label: t('tools.text-json-diff.granularityLine') },
  { value: 'word', label: t('tools.text-json-diff.granularityWord') },
  { value: 'character', label: t('tools.text-json-diff.granularityCharacter') },
]);
const currentGranularityLabel = computed(
  () =>
    granularityOptions.value.find((option) => option.value === granularity.value)?.label ??
    granularityOptions.value[0]!.label,
);
const granularityActions = computed<Action[]>(() =>
  granularityOptions.value.map((option) => [
    option.value,
    option.label,
    () => {
      granularity.value = option.value as 'line' | 'word' | 'character';
    },
  ]),
);
const ignoreCase = computed({
  get: () => d.optCase === '1',
  set: (value: boolean) => {
    d.optCase = value ? '1' : '0';
  },
});
const ignoreWhitespace = computed({
  get: () => d.optWs === '1',
  set: (value: boolean) => {
    d.optWs = value ? '1' : '0';
  },
});
const ignoreBlankLines = computed({
  get: () => d.optBlank === '1',
  set: (value: boolean) => {
    d.optBlank = value ? '1' : '0';
  },
});
const ignoreOrder = computed({
  get: () => d.sort === '1',
  set: (value: boolean) => {
    d.sort = value ? '1' : '0';
  },
});
const sideBySide = computed({
  get: () => d.view !== 'inline',
  set: (value: boolean) => {
    d.view = value ? 'split' : 'inline';
  },
});

const editorRef = ref<DiffEditorHandle | null>(null);
const settingsRef = ref<HTMLElement | null>(null);
const settingsOpen = ref(false);
const panelOpen = ref(savedPrefs.panelOpen !== false && savedPrefs.panelOpen !== '0');
const comparing = ref(false);
const originalJsonError = ref('');
const modifiedJsonError = ref('');
const textChanges = shallowRef<DiffRow[]>([]);
const structuralDifferences = shallowRef<StructuralDifference[]>([]);
const structuralSummary = ref({ added: 0, removed: 0, modified: 0, typeChanged: 0 });
const alignedLeft = ref('');
const alignedRight = ref('');
const jsonAligned = ref(false);
const currentDifference = ref(0);
const activePointer = ref('');
const copiedSide = ref<'original' | 'modified' | null>(null);

let compareTimer: ReturnType<typeof setTimeout> | undefined;
let copyTimer: ReturnType<typeof setTimeout> | undefined;

const editorOriginal = computed({
  get: () => (mode.value === 'text' ? d.text : jsonAligned.value ? alignedLeft.value : d.jsonLeft),
  set: (value: string) => {
    leftModel.value = value;
  },
});
const editorModified = computed({
  get: () =>
    mode.value === 'text' ? d.right : jsonAligned.value ? alignedRight.value : d.jsonRight,
  set: (value: string) => {
    rightModel.value = value;
  },
});

const differenceCount = computed(() => {
  if (mode.value === 'json') {
    if (originalJsonError.value || modifiedJsonError.value) return 0;
    return structuralDifferences.value.length;
  }
  return textChanges.value.length;
});

const counterLabel = computed(() => {
  if (comparing.value) return t('tools.text-json-diff.comparing');
  if (mode.value === 'json' && (originalJsonError.value || modifiedJsonError.value)) return '— / —';
  return differenceCount.value ? `${currentDifference.value} / ${differenceCount.value}` : '0 / 0';
});

const language = computed(() => (mode.value === 'json' ? 'json' : 'plaintext'));

function runCompare(): void {
  clearTimeout(compareTimer);
  comparing.value = false;
  if (mode.value === 'text') {
    jsonAligned.value = false;
    originalJsonError.value = '';
    modifiedJsonError.value = '';
    structuralDifferences.value = [];
    const result = compareText(leftModel.value, rightModel.value, {
      granularity: granularity.value,
      ignore: {
        case: ignoreCase.value,
        whitespace: ignoreWhitespace.value,
        blankLines: ignoreBlankLines.value,
      },
    });
    textChanges.value = result.changeIndexes.map((i) => result.rows[i]!);
    currentDifference.value = textChanges.value.length ? 1 : 0;
    return;
  }

  textChanges.value = [];
  const sideError = (text: string): string => {
    if (!text.trim()) return '';
    const diag = analyzeJson(text, false);
    if (diag.ok) return '';
    return t('tools.text-json-diff.errorPosition', {
      line: diag.line,
      column: diag.column,
      reason: diag.reason,
    });
  };
  originalJsonError.value = sideError(leftModel.value);
  modifiedJsonError.value = sideError(rightModel.value);
  const leftOk = !originalJsonError.value;
  const rightOk = !modifiedJsonError.value;

  if (leftOk && rightOk && leftModel.value.trim() && rightModel.value.trim()) {
    try {
      const json = compareJson(leftModel.value, rightModel.value, ignoreOrder.value);
      structuralDifferences.value = json.differences;
      structuralSummary.value = json.summary;
      alignedLeft.value = json.leftText;
      alignedRight.value = json.rightText;
      jsonAligned.value = true;
      currentDifference.value = json.differences.length ? 1 : 0;
    } catch (error) {
      structuralDifferences.value = [];
      structuralSummary.value = { added: 0, removed: 0, modified: 0, typeChanged: 0 };
      originalJsonError.value =
        error instanceof Error ? error.message : t('tools.text-json-diff.errorJsonInvalid');
      jsonAligned.value = false;
      currentDifference.value = 0;
    }
  } else {
    structuralDifferences.value = [];
    structuralSummary.value = { added: 0, removed: 0, modified: 0, typeChanged: 0 };
    jsonAligned.value = false;
    currentDifference.value = 0;
  }
  activePointer.value = '';
}

function scheduleCompare(): void {
  comparing.value = true;
  clearTimeout(compareTimer);
  compareTimer = setTimeout(runCompare, COMPARE_DELAY);
}

watch(
  [
    leftModel,
    rightModel,
    mode,
    granularity,
    ignoreCase,
    ignoreWhitespace,
    ignoreBlankLines,
    ignoreOrder,
  ],
  () => {
    emit('dirty', !!(d.text || d.right || d.jsonLeft || d.jsonRight));
    scheduleCompare();
  },
);

watch(
  [
    mode,
    granularity,
    ignoreCase,
    ignoreWhitespace,
    ignoreBlankLines,
    ignoreOrder,
    sideBySide,
    panelOpen,
  ],
  () => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          mode: mode.value,
          granularity: granularity.value,
          optCase: d.optCase,
          optWs: d.optWs,
          optBlank: d.optBlank,
          sort: d.sort,
          sideBySide: sideBySide.value,
          panelOpen: panelOpen.value,
        }),
      );
    } catch {
      // 本地存储不可用时只保留会话内偏好
    }
  },
);

watch(
  () => props.action,
  (actionId) => {
    if (actionId === 'json' || actionId === 'text') d.mode = actionId;
  },
  { immediate: true },
);

function showStatus(message: string, tone: 'success' | 'error' = 'success'): void {
  showToast(message, {
    kind: tone === 'error' ? 'error' : 'success',
    key: STATUS_KEY,
    duration: tone === 'error' ? 4200 : 2000,
  });
}

function swapContent(): void {
  const value = leftModel.value;
  leftModel.value = rightModel.value;
  rightModel.value = value;
  void nextTick(runCompare);
}

function loadExample(): void {
  if (mode.value === 'text') {
    leftModel.value = TEXT_EXAMPLE.original;
    rightModel.value = TEXT_EXAMPLE.modified;
  } else {
    leftModel.value = JSON_EXAMPLE.original;
    rightModel.value = JSON_EXAMPLE.modified;
  }
  runCompare();
}

function clearSide(side: 'original' | 'modified'): void {
  if (side === 'original') leftModel.value = '';
  else rightModel.value = '';
  showStatus(
    t(
      side === 'original'
        ? 'tools.text-json-diff.statusOriginalCleared'
        : 'tools.text-json-diff.statusModifiedCleared',
    ),
  );
}

async function copySide(side: 'original' | 'modified'): Promise<void> {
  try {
    await navigator.clipboard.writeText(side === 'original' ? leftModel.value : rightModel.value);
    copiedSide.value = side;
    showStatus(
      t(
        side === 'original'
          ? 'tools.text-json-diff.statusOriginalCopied'
          : 'tools.text-json-diff.statusModifiedCopied',
      ),
    );
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      if (copiedSide.value === side) copiedSide.value = null;
    }, 1600);
  } catch {
    showStatus(t('tools.text-json-diff.errorCopy'), 'error');
  }
}

function revealDifference(index: number): void {
  const total = differenceCount.value;
  if (!total) return;
  const normalized = ((index % total) + total) % total;
  currentDifference.value = normalized + 1;
  if (mode.value === 'text') {
    const row = textChanges.value[normalized];
    if (row)
      editorRef.value?.reveal(
        row.leftLine ?? row.rightLine ?? 1,
        row.rightLine ?? row.leftLine ?? 1,
      );
    return;
  }
  const difference = structuralDifferences.value[normalized];
  if (!difference) return;
  activePointer.value = difference.pointer;
  editorRef.value?.reveal(difference.originalLine ?? 1, difference.modifiedLine ?? 1);
}

function moveDifference(direction: 'previous' | 'next'): void {
  if (!differenceCount.value) return;
  revealDifference(currentDifference.value - 1 + (direction === 'next' ? 1 : -1));
}

const kindLabels = computed<Record<StructuralDiffKind, string>>(() => ({
  added: t('tools.text-json-diff.kindAdded'),
  removed: t('tools.text-json-diff.kindRemoved'),
  modified: t('tools.text-json-diff.kindModified'),
  'type-changed': t('tools.text-json-diff.kindTypeChanged'),
}));

function describeDifference(difference: StructuralDifference): string {
  if (difference.kind === 'added') return difference.modifiedValue ?? '';
  if (difference.kind === 'removed') return difference.originalValue ?? '';
  return `${difference.originalValue ?? ''} → ${difference.modifiedValue ?? ''}`;
}

function onRootKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !settingsOpen.value) return;
  event.preventDefault();
  event.stopPropagation();
  settingsOpen.value = false;
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!settingsOpen.value) return;
  if (event.target instanceof Node && settingsRef.value?.contains(event.target)) return;
  settingsOpen.value = false;
}

onMounted(() => {
  runCompare();
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
});

onBeforeUnmount(() => {
  clearTimeout(compareTimer);
  clearTimeout(copyTimer);
  dismissToastKey(STATUS_KEY);
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
});

const hasContent = computed(() => !!(leftModel.value || rightModel.value));

useToolCommands(props, () => [
  ['swap', t('tools.text-json-diff.menuSwap'), swapContent, hasContent.value],
  [
    'previous',
    t('tools.text-json-diff.prevDiff'),
    () => moveDifference('previous'),
    differenceCount.value > 0,
    'view',
  ],
  [
    'next',
    t('tools.text-json-diff.nextDiff'),
    () => moveDifference('next'),
    differenceCount.value > 0,
    'view',
  ],
  ['sample', t('tools.text-json-diff.menuSample'), loadExample],
  [
    'copy-left',
    t('tools.text-json-diff.menuCopyLeft'),
    () => copySide('original'),
    !!leftModel.value,
    'edit',
  ],
  [
    'copy-right',
    t('tools.text-json-diff.menuCopyRight'),
    () => copySide('modified'),
    !!rightModel.value,
    'edit',
  ],
  [
    'clear',
    t('tools.text-json-diff.menuClearAll'),
    () => {
      leftModel.value = '';
      rightModel.value = '';
    },
    hasContent.value,
    'edit',
  ],
]);

const openFiles = useTextImport(
  () => leftModel.value,
  () => props.shown,
  (raw, file) => {
    leftModel.value = raw;
    if (/\.jsonc?$/i.test(file.name)) d.mode = 'json';
    showStatus(t('tools.text-json-diff.statusFileLoaded', { name: file.name }));
  },
);
watch(
  () => props.incoming,
  async (file) => {
    if (!file) return;
    emit('received', await openFiles([file]));
  },
  { immediate: true },
);
</script>

<template>
  <section class="text-diff" :aria-label="t('tools.text-json-diff')" @keydown="onRootKeydown">
    <header class="text-diff__toolbar">
      <div
        class="text-diff__seg"
        role="group"
        :aria-label="t('tools.text-json-diff.modeGroupAria')"
      >
        <button
          type="button"
          :class="{ 'is-active': mode === 'text' }"
          :aria-pressed="mode === 'text'"
          @click="mode = 'text'"
        >
          <IconFileText :size="15" aria-hidden="true" />{{ t('tools.text-json-diff.modeText') }}
        </button>
        <button
          type="button"
          :class="{ 'is-active': mode === 'json' }"
          :aria-pressed="mode === 'json'"
          @click="mode = 'json'"
        >
          <IconBraces :size="15" aria-hidden="true" />JSON
        </button>
      </div>

      <div v-if="mode === 'text'" class="text-diff__granularity">
        <span class="text-diff__granularity-label">{{
          t('tools.text-json-diff.granularityLabel')
        }}</span>
        <div class="text-diff__granularity-menu">
          <ToolActionMenu
            :label="currentGranularityLabel"
            :aria-label="t('tools.text-json-diff.granularityAria')"
            :title="t('tools.text-json-diff.granularityAria')"
            :items="granularityActions"
            :active-id="granularity"
          />
        </div>
      </div>

      <div class="text-diff__spacer"></div>

      <div
        class="text-diff__navigation"
        role="group"
        :aria-label="t('tools.text-json-diff.navAria')"
      >
        <span class="text-diff__counter" aria-live="polite">{{ counterLabel }}</span>
        <button
          type="button"
          :aria-label="t('tools.text-json-diff.prevDiff')"
          :title="t('tools.text-json-diff.prevDiff')"
          :disabled="!differenceCount"
          @click="moveDifference('previous')"
        >
          <IconChevronUp :size="16" aria-hidden="true" />
        </button>
        <button
          type="button"
          :aria-label="t('tools.text-json-diff.nextDiff')"
          :title="t('tools.text-json-diff.nextDiff')"
          :disabled="!differenceCount"
          @click="moveDifference('next')"
        >
          <IconChevronDown :size="16" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        class="text-diff__icon"
        :aria-label="t('tools.text-json-diff.swap')"
        :title="t('tools.text-json-diff.swapTitle')"
        @click="swapContent"
      >
        <IconArrowsExchange :size="17" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="text-diff__icon"
        :aria-label="t('tools.text-json-diff.sample')"
        :title="t('tools.text-json-diff.sample')"
        @click="loadExample"
      >
        <IconSparkles :size="17" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="text-diff__icon text-diff__layout-toggle"
        :class="{ 'is-active': sideBySide }"
        :aria-pressed="sideBySide"
        :aria-label="
          sideBySide ? t('tools.text-json-diff.toInline') : t('tools.text-json-diff.toSideBySide')
        "
        :title="
          sideBySide
            ? t('tools.text-json-diff.inlineTitle')
            : t('tools.text-json-diff.sideBySideTitle')
        "
        @click="sideBySide = !sideBySide"
      >
        <IconColumns :size="17" aria-hidden="true" />
      </button>

      <button
        v-if="mode === 'json' && !panelOpen"
        type="button"
        class="text-diff__icon"
        :aria-label="t('tools.text-json-diff.openStructure')"
        :title="t('tools.text-json-diff.structureTitle')"
        @click="panelOpen = true"
      >
        <IconListDetails :size="17" aria-hidden="true" />
      </button>

      <div ref="settingsRef" class="text-diff__settings">
        <button
          type="button"
          class="text-diff__icon"
          :class="{ 'is-active': settingsOpen }"
          :aria-expanded="settingsOpen"
          aria-haspopup="true"
          :aria-label="t('tools.text-json-diff.settingsAria')"
          :title="t('tools.text-json-diff.settingsTitle')"
          @click="settingsOpen = !settingsOpen"
        >
          <IconSettings :size="17" aria-hidden="true" />
        </button>
        <div
          v-if="settingsOpen"
          class="text-diff__settings-popover context-menu-glass liquid-lite"
          role="group"
          :aria-label="t('tools.text-json-diff.ignoreRules')"
        >
          <strong>{{ t('tools.text-json-diff.ignoreRules') }}</strong>
          <label>
            <input v-model="ignoreCase" type="checkbox" />{{ t('tools.text-json-diff.ignoreCase') }}
          </label>
          <label>
            <input v-model="ignoreWhitespace" type="checkbox" />{{
              t('tools.text-json-diff.ignoreWhitespace')
            }}
          </label>
          <label>
            <input v-model="ignoreBlankLines" type="checkbox" />{{
              t('tools.text-json-diff.ignoreBlankLines')
            }}
          </label>
          <label v-if="mode === 'json'">
            <input v-model="ignoreOrder" type="checkbox" />{{
              t('tools.text-json-diff.ignoreOrder')
            }}
          </label>
          <p>{{ t('tools.text-json-diff.prefsNote') }}</p>
        </div>
      </div>
    </header>

    <div
      v-if="mode === 'json' && (originalJsonError || modifiedJsonError)"
      class="text-diff__errors"
    >
      <p v-if="originalJsonError">
        <strong>{{ t('tools.text-json-diff.originalErrorPrefix') }}</strong>{{ originalJsonError }}
      </p>
      <p v-if="modifiedJsonError">
        <strong>{{ t('tools.text-json-diff.modifiedErrorPrefix') }}</strong>{{ modifiedJsonError }}
      </p>
    </div>

    <div
      class="text-diff__workspace"
      :class="{ 'has-structure-panel': mode === 'json' && panelOpen }"
    >
      <div class="text-diff__editor-pane">
        <div class="text-diff__labels">
          <div>
            <strong>{{ t('tools.text-json-diff.originalLabel') }}</strong>
            <span class="text-diff__label-actions">
              <button
                type="button"
                :title="t('tools.text-json-diff.copyOriginal')"
                :aria-label="t('tools.text-json-diff.copyOriginal')"
                @click="copySide('original')"
              >
                <IconCheck
                  v-if="copiedSide === 'original'"
                  :size="14"
                  class="copied-check"
                  aria-hidden="true"
                />
                <IconCopy v-else :size="14" aria-hidden="true" />
              </button>
              <button
                type="button"
                :title="t('tools.text-json-diff.clearOriginal')"
                :aria-label="t('tools.text-json-diff.clearOriginal')"
                @click="clearSide('original')"
              >
                <IconTrash :size="14" aria-hidden="true" />
              </button>
            </span>
          </div>
          <div>
            <strong>{{ t('tools.text-json-diff.modifiedLabel') }}</strong>
            <span class="text-diff__label-actions">
              <button
                type="button"
                :title="t('tools.text-json-diff.copyModified')"
                :aria-label="t('tools.text-json-diff.copyModified')"
                @click="copySide('modified')"
              >
                <IconCheck
                  v-if="copiedSide === 'modified'"
                  :size="14"
                  class="copied-check"
                  aria-hidden="true"
                />
                <IconCopy v-else :size="14" aria-hidden="true" />
              </button>
              <button
                type="button"
                :title="t('tools.text-json-diff.clearModified')"
                :aria-label="t('tools.text-json-diff.clearModified')"
                @click="clearSide('modified')"
              >
                <IconTrash :size="14" aria-hidden="true" />
              </button>
            </span>
          </div>
        </div>

        <MonacoDiffEditor
          ref="editorRef"
          v-model:original="editorOriginal"
          v-model:modified="editorModified"
          :language="language"
          :granularity="granularity"
          :ignore-case="ignoreCase"
          :ignore-whitespace="ignoreWhitespace"
          :ignore-blank-lines="ignoreBlankLines"
          :ignore-trim-whitespace="ignoreWhitespace"
          :render-side-by-side="sideBySide"
        />
      </div>

      <aside
        v-if="mode === 'json' && panelOpen"
        class="text-diff__panel"
        :aria-label="t('tools.text-json-diff.structureTitle')"
      >
        <header>
          <div>
            <strong>{{ t('tools.text-json-diff.structureTitle') }}</strong>
            <span>{{
              t('tools.text-json-diff.itemCount', { count: structuralDifferences.length })
            }}</span>
          </div>
          <button
            type="button"
            :aria-label="t('tools.text-json-diff.closeStructure')"
            :title="t('tools.text-json-diff.closeStructure')"
            @click="panelOpen = false"
          >
            <IconX :size="16" aria-hidden="true" />
          </button>
        </header>

        <div v-if="structuralDifferences.length" class="text-diff__panel-summary mono">
          <span class="is-added">+{{ structuralSummary.added }}</span>
          <span class="is-removed">−{{ structuralSummary.removed }}</span>
          <span class="is-modified">~{{ structuralSummary.modified }}</span>
          <span class="is-type-changed">T{{ structuralSummary.typeChanged }}</span>
        </div>

        <ol v-if="structuralDifferences.length" class="text-diff__panel-list">
          <li
            v-for="(difference, index) in structuralDifferences"
            :key="`${difference.kind}:${difference.pointer}`"
          >
            <button
              type="button"
              :class="{ 'is-current': activePointer === difference.pointer }"
              @click="revealDifference(index)"
            >
              <span class="text-diff__kind" :class="`is-${difference.kind}`">{{
                kindLabels[difference.kind]
              }}</span>
              <code>{{ difference.pointer || t('tools.text-json-diff.rootNode') }}</code>
              <small>{{ describeDifference(difference) }}</small>
            </button>
          </li>
        </ol>

        <div v-else class="text-diff__panel-empty">
          <IconListDetails :size="24" aria-hidden="true" />
          <p>
            {{
              originalJsonError || modifiedJsonError
                ? t('tools.text-json-diff.emptyInvalidJson')
                : t('tools.text-json-diff.emptyNoDiff')
            }}
          </p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.text-diff {
  --diff-accent: var(--meowv-os-accent);
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: transparent;
  flex-direction: column;
  container-type: inline-size;
}

.text-diff__toolbar {
  position: relative;
  z-index: 10;
  display: flex;
  min-height: 44px;
  padding: 5px 8px;
  border-bottom: 1px solid var(--meowv-os-divider);
  align-items: center;
  flex: none;
  gap: 5px;
  background: transparent;
  flex-wrap: wrap;
}

.text-diff button {
  display: inline-flex;
  min-height: 30px;
  padding: 0 8px !important;
  border: 0;
  border-radius: 6px;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: transparent !important;
  color: var(--text-secondary) !important;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.text-diff button:hover:not(:disabled),
.text-diff button:focus-visible,
.text-diff button.is-active {
  background: color-mix(in srgb, var(--diff-accent) 11%, transparent) !important;
  color: var(--diff-accent) !important;
}
.text-diff button:disabled {
  opacity: 0.42;
  cursor: default;
}

.text-diff__seg {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 8px;
  align-items: center;
  background: var(--field);
  gap: 2px;
}
.text-diff__seg button.is-active {
  background: var(--surface) !important;
  color: var(--text) !important;
  box-shadow: 0 1px 4px rgb(15 23 42 / 10%);
}
.text-diff .text-diff__seg button.is-active {
  color: var(--diff-accent) !important;
}

.text-diff__granularity {
  display: inline-flex;
  min-height: 30px;
  padding-left: 8px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 8px;
  align-items: center;
  background: var(--field);
  color: var(--text-muted);
  font-size: 11px;
}
.text-diff .text-diff__granularity-menu button {
  padding-right: 6px !important;
  color: var(--text) !important;
  font-size: 12px;
}

.text-diff__spacer {
  flex: 1;
}

.text-diff__navigation {
  display: inline-flex;
  min-height: 30px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 8px;
  align-items: center;
  overflow: hidden;
}
.text-diff .text-diff__navigation button {
  min-width: 28px;
  padding: 0 !important;
  border-left: 1px solid var(--meowv-os-divider);
  border-radius: 0;
}
.text-diff__counter {
  min-width: 62px;
  padding: 0 8px;
  color: var(--text-muted);
  text-align: center;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}

.text-diff .text-diff__icon,
.text-diff__settings > .text-diff__icon {
  width: 30px;
  padding: 0 !important;
}

.text-diff__settings {
  position: relative;
}
.text-diff__settings-popover {
  position: absolute;
  z-index: 40;
  top: calc(100% + 8px);
  right: 0;
  display: grid;
  width: 236px;
  padding: 12px;
  gap: 8px;
}
.text-diff__settings-popover strong {
  color: var(--text);
  font-size: 12px;
}
.text-diff__settings-popover label {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text);
  font-size: 12px;
}
.text-diff__settings-popover input {
  accent-color: var(--diff-accent);
}
.text-diff__settings-popover p {
  margin: 2px 0 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.5;
}

.text-diff__errors {
  display: grid;
  padding: 6px 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--meowv-os-danger) 30%, var(--meowv-os-divider));
  background: color-mix(in srgb, var(--meowv-os-danger) 8%, transparent);
  grid-template-columns: repeat(2, minmax(0, 1fr));
  flex: none;
  gap: 12px;
}
.text-diff__errors p {
  min-width: 0;
  margin: 0;
  color: var(--meowv-os-danger);
  font-size: 11px;
  line-height: 1.45;
}

.text-diff__workspace {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.text-diff__editor-pane {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}
.text-diff__labels {
  display: grid;
  min-height: 33px;
  border-bottom: 1px solid var(--meowv-os-divider);
  grid-template-columns: repeat(2, minmax(0, 1fr));
  flex: none;
  background: transparent;
}
.text-diff__labels > div {
  display: flex;
  min-width: 0;
  padding: 0 6px 0 12px;
  align-items: center;
  justify-content: space-between;
}
.text-diff__labels > div + div {
  border-left: 1px solid var(--meowv-os-divider);
}
.text-diff__labels strong {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-diff__label-actions {
  display: inline-flex;
  gap: 1px;
}
.text-diff .text-diff__label-actions button {
  display: inline-grid;
  width: 26px;
  min-height: 26px;
  padding: 0 !important;
  place-items: center;
}
.copied-check {
  color: var(--meowv-os-success) !important;
}

.text-diff__panel {
  display: flex;
  width: clamp(260px, 30%, 340px);
  border-left: 1px solid var(--meowv-os-divider);
  background: transparent;
  flex: none;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}
.text-diff__panel > header {
  display: flex;
  min-height: 33px;
  padding: 0 6px 0 12px;
  border-bottom: 1px solid var(--meowv-os-divider);
  align-items: center;
  justify-content: space-between;
  flex: none;
}
.text-diff__panel > header > div {
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
}
.text-diff__panel > header strong {
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
}
.text-diff__panel > header span {
  color: var(--text-muted);
  font-size: 10px;
}
.text-diff .text-diff__panel > header button {
  width: 26px;
  min-height: 26px;
  padding: 0 !important;
}

.text-diff__panel-summary {
  display: flex;
  padding: 7px 10px;
  border-bottom: 1px solid var(--meowv-os-divider);
  flex: none;
  gap: 6px;
  font-size: 11px;
}
.text-diff__panel-summary span,
.text-diff__kind {
  padding: 2px 6px;
  border-radius: 5px;
  font-weight: 600;
}
.text-diff .is-added {
  background: light-dark(#e5f6ef, #1d8a5b28);
  color: light-dark(#157347, #7ce8b5);
}
.text-diff .is-removed {
  background: light-dark(#fdebea, #ef444426);
  color: light-dark(#c2342b, #fca5a5);
}
.text-diff .is-modified {
  background: light-dark(#fef3dc, #e69b2428);
  color: light-dark(#9a6208, #f5c97a);
}
.text-diff .is-type-changed {
  background: light-dark(#f5e8f6, #b35bd624);
  color: light-dark(#8f3089, #e5a8fa);
}

.text-diff__panel-list {
  display: flex;
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 6px;
  overflow: auto;
  flex-direction: column;
  gap: 3px;
  list-style: none;
}
.text-diff__panel-list li {
  min-width: 0;
}
.text-diff .text-diff__panel-list button {
  display: grid;
  width: 100%;
  min-height: 0;
  padding: 6px 7px !important;
  border: 1px solid transparent;
  border-radius: 7px;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  justify-items: start;
  gap: 3px 6px;
  background: transparent !important;
  color: var(--text) !important;
  text-align: left;
}
.text-diff .text-diff__panel-list button:hover,
.text-diff .text-diff__panel-list button.is-current {
  border-color: var(--meowv-os-divider);
  background: var(--meowv-os-hover) !important;
}
.text-diff__panel-list code {
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-diff__panel-list small {
  overflow: hidden;
  max-width: 100%;
  color: var(--text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  grid-column: 1 / -1;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-diff__kind {
  font-size: 10px;
}
.text-diff__panel-empty {
  display: flex;
  flex: 1;
  padding: 20px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 8px;
  color: var(--text-muted);
  text-align: center;
}
.text-diff__panel-empty p {
  margin: 0;
  font-size: 11px;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@container (max-width: 820px) {
  .text-diff__workspace.has-structure-panel {
    flex-direction: column;
  }
  .text-diff__workspace.has-structure-panel .text-diff__panel {
    width: 100%;
    max-height: 36%;
    border-top: 1px solid var(--meowv-os-divider);
    border-left: 0;
  }
}
@container (max-width: 560px) {
  .text-diff__granularity-label {
    display: none;
  }
  .text-diff__counter {
    min-width: 48px;
  }
  .text-diff__errors {
    grid-template-columns: minmax(0, 1fr);
    gap: 3px;
  }
}
</style>

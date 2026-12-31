<script setup lang="ts">
import { defaultT } from '@/i18n';
import ToolSplitView from '../../components/ToolSplitView.vue';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { computed, ref, watch } from 'vue';
import { convert, type HexFormat, type UrlScope } from './convert';
import { useTextImport } from '../../shared/useTextImport';
import { useCopy } from '../../shared/useCopy';
import { useKeyedErrorToast } from '../../shared/notifications';
import { download } from '../../shared/files';
import ImportFiles from '../../components/ImportFiles.vue';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  action?: string;
  id?: string;
  shown?: boolean;
  incoming?: File;
  draft: Record<string, string>;
  active?: boolean;
}>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.mode ??= 'Base64';
d.dir ??= 'encode';
useSelectedAction(props, () => (d.mode === 'Base64' ? d.dir || 'encode' : ''));
d.urlSafe ??= '0';
d.urlScope ??= 'component';
d.hexFormat ??= 'spaced';

const modes = computed(() => [
  { id: 'Base64', label: 'Base64' },
  { id: 'URL', label: 'URL' },
  { id: 'Unicode', label: 'Unicode' },
  { id: 'HTML', label: defaultT('tools.encoding-converter.htmlEntities') },
  { id: 'Hex', label: 'Hex' },
]);

const transformation = computed(() => {
  try {
    return {
      value: convert(d.text, d.mode, d.dir === 'decode', {
        urlSafe: d.urlSafe === '1',
        urlScope: (d.urlScope as UrlScope) || 'component',
        hexFormat: (d.hexFormat as HexFormat) || 'spaced',
      }),
      error: '',
    };
  } catch (error) {
    return { value: '', error: error instanceof Error ? error.message : String(error) };
  }
});
useKeyedErrorToast(() => transformation.value.error, 'tools-encoding-error');

watch(
  () => [d.text, d.mode, d.dir, d.urlSafe, d.urlScope, d.hexFormat, transformation.value.value],
  () => {
    d.result = transformation.value.error ? '' : transformation.value.value;
    emit('dirty', !!d.text);
  },
  { immediate: true },
);

function stats(value: string) {
  return defaultT('tools.encoding-converter.charactersBytes', {
    characters: Array.from(value).length,
    bytes: new TextEncoder().encode(value).length,
  });
}

function swapDirection() {
  if (transformation.value.error || !transformation.value.value) return;
  d.text = transformation.value.value;
  d.dir = d.dir === 'encode' ? 'decode' : 'encode';
}
function loadExample() {
  d.dir = 'encode';
  d.text = defaultT('tools.encoding-converter.helloMeowvos');
}
function clearAll() {
  d.text = '';
  d.result = '';
}
function saveTxt() {
  if (!transformation.value.value || transformation.value.error) return;
  download(
    new Blob([transformation.value.value], { type: 'text/plain;charset=utf-8' }),
    `meowv-${d.mode.toLowerCase()}.txt`,
  );
}
const { copy, copied, fallback, manual, reset } = useCopy();
const previous = ref<string>();
watch(
  () => d.text,
  () => {
    previous.value = undefined;
    reset();
  },
  { flush: 'sync' },
);
const readFile = useTextImport(
  () => d.text,
  () => props.shown,
  (raw) => {
    const before = d.text;
    d.text = raw;
    previous.value = before;
  },
);
watch(
  () => props.incoming,
  async (file) => {
    if (file) emit('received', await readFile([file]));
  },
  { immediate: true },
);
const options = ref(false),
  picker = ref<InstanceType<typeof ImportFiles>>();
const track = useToolCommands(props, () => [
  ['encode', defaultT('tools.encoding-converter.encode'), () => (d.dir = 'encode')],
  ['decode', defaultT('tools.encoding-converter.decode'), () => (d.dir = 'decode')],
  ['swap', defaultT('common.swap'), swapDirection, !!transformation.value.value],
  ['clear', defaultT('tools.encoding-converter.clearContent'), clearAll, !!d.text, 'edit'],
  ['open', defaultT('tools.encoding-converter.openFile'), () => picker.value?.open(), true, 'file'],
  ['export', defaultT('common.export'), saveTxt, !!d.result, 'file'],
]);
watch(
  () => props.action,
  (a) => {
    if (a) {
      d.mode = 'Base64';
      d.dir = a === 'decode' ? 'decode' : 'encode';
    }
  },
  { immediate: true },
);
watch(
  () => [d.text, d.mode, d.dir],
  () => {
    if (d.text) track(d.mode === 'Base64' ? d.dir : '');
  },
);
</script>

<template>
  <div class="bar">
    <select
      class="type-select"
      :aria-label="defaultT('tools.encoding-converter.encodingType')"
      v-model="d.mode"
    >
      <option v-for="m in modes" :key="m.id" :value="m.id">{{ m.label }}</option>
    </select>
    <div
      class="seg types"
      role="group"
      :aria-label="defaultT('tools.encoding-converter.encodingType')"
    >
      <button
        v-for="m in modes"
        :key="m.id"
        type="button"
        :aria-pressed="d.mode === m.id"
        @click="d.mode = m.id"
      >
        {{ m.label }}
      </button>
    </div>
    <div
      class="seg"
      role="group"
      :aria-label="defaultT('tools.encoding-converter.conversionDirection')"
    >
      <button type="button" :aria-pressed="d.dir === 'encode'" @click="d.dir = 'encode'">
        {{ defaultT('tools.encoding-converter.encode') }}
      </button>
      <button type="button" :aria-pressed="d.dir === 'decode'" @click="d.dir = 'decode'">
        {{ defaultT('tools.encoding-converter.decode') }}
      </button>
    </div>
    <button
      type="button"
      class="swap-btn"
      :title="defaultT('tools.encoding-converter.swapInputAndOutput')"
      :aria-label="defaultT('tools.encoding-converter.swapAndReverseDirection')"
      :disabled="!!transformation.error || !transformation.value"
      @click="swapDirection"
    >
      <UiIcon name="swap" :size="18" class="swap-icon" />
    </button>

    <button
      v-if="['Base64', 'URL', 'Hex'].includes(d.mode)"
      :aria-expanded="options"
      @click="options = !options"
    >
      <UiIcon name="adjustments" :size="18" />{{ defaultT('tools.encoding-converter.options') }}
    </button>
  </div>
  <div
    v-if="options && ['Base64', 'URL', 'Hex'].includes(d.mode)"
    class="bar"
    style="min-height: 30px"
  >
    <label v-if="d.mode === 'Base64'">
      <input
        type="checkbox"
        :checked="d.urlSafe === '1'"
        @change="d.urlSafe = ($event.target as HTMLInputElement).checked ? '1' : '0'"
      />
      {{ defaultT('tools.encoding-converter.urlSafeReplaceWithAndOmit') }}
    </label>
    <label v-if="d.mode === 'URL'">
      {{ defaultT('tools.encoding-converter.range') }}
      <select
        v-model="d.urlScope"
        :aria-label="defaultT('tools.encoding-converter.urlEncodingScope')"
      >
        <option value="component">
          {{ defaultT('tools.encoding-converter.urlComponentEncodeuricomponent') }}
        </option>
        <option value="full">
          {{ defaultT('tools.encoding-converter.fullUrlEncodeuriPreserve') }}
        </option>
      </select>
    </label>
    <label v-if="d.mode === 'Hex'">
      {{ defaultT('tools.encoding-converter.format') }}
      <select
        v-model="d.hexFormat"
        :aria-label="defaultT('tools.encoding-converter.hexOutputFormat')"
      >
        <option value="spaced">{{ defaultT('tools.encoding-converter.4865Spaced') }}</option>
        <option value="compact">{{ defaultT('tools.encoding-converter.4865Compact') }}</option>
        <option value="prefixed">0x48 0x65</option>
        <option value="escaped">\x48\x65</option>
      </select>
    </label>
    <span class="hint">{{
      defaultT('tools.encoding-converter.convertsAutomaticallyAsYouType')
    }}</span>
  </div>

  <ToolSplitView sync>
    <section class="tool-card text-area-card">
      <div class="tool-card-head">
        <span
          >{{ modes.find((m) => m.id === d.mode)?.label }}
          {{
            d.dir === 'encode'
              ? defaultT('tools.encoding-converter.input')
              : defaultT('tools.encoding-converter.encodedInput')
          }}</span
        >
        <div class="bar">
          <ImportFiles
            ref="picker"
            :label="defaultT('tools.encoding-converter.openFile')"
            accept=".txt,.text,text/plain"
            :primary="false"
            @files="readFile"
          />
          <button
            v-if="previous !== undefined"
            @click="
              d.text = previous!;
              previous = undefined;
            "
          >
            {{ defaultT('tools.encoding-converter.undoImport') }}</button><button
            type="button"
            @click="loadExample"
          >
            {{ defaultT('common.sample') }}
          </button>
          <button
            type="button"
            :disabled="!d.text"
            :aria-label="defaultT('tools.encoding-converter.clearInput')"
            @click="clearAll"
          >
            <UiIcon name="delete" :size="18" />
          </button>
        </div>
      </div>
      <textarea
        :aria-label="defaultT('tools.encoding-converter.conversionInput')"
        v-model="d.text"
        :placeholder="defaultT('tools.encoding-converter.enterTextToConvert')"
        spellcheck="false"
      />
      <small class="hint">{{ stats(d.text) }}</small>
    </section>

    <template #right>
      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span
            >{{ modes.find((m) => m.id === d.mode)?.label }}
            {{
              d.dir === 'encode'
                ? defaultT('tools.encoding-converter.encodedResult')
                : defaultT('tools.encoding-converter.decodedResult')
            }}</span
          >
          <div class="bar">
            <button
              type="button"
              :disabled="!transformation.value || !!transformation.error"
              :aria-label="defaultT('common.copyResult')"
              :title="defaultT('common.copyResult')"
              @click="copy(transformation.value)"
            >
              <UiIcon :name="copied ? 'confirm' : 'copy'" :size="18" />
            </button>
            <button
              type="button"
              :disabled="!transformation.value || !!transformation.error"
              @click="saveTxt"
            >
              {{ defaultT('common.save') }}
            </button>
          </div>
        </div>
        <textarea
          :aria-label="defaultT('tools.encoding-converter.conversionResult')"
          readonly
          :value="transformation.value"
          :placeholder="defaultT('tools.encoding-converter.resultsUpdateAsYouType')"
        />
        <small class="hint">{{ stats(transformation.value) }}</small>
      </section></template
    ></ToolSplitView
  >

  <input
    v-if="fallback"
    ref="manual"
    readonly
    :value="fallback"
    :aria-label="defaultT('tools.encoding-converter.copyContentManually')"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

<style scoped>
.type-select {
  display: none;
}
@container (max-width:650px) {
  .types.seg {
    display: none;
  }
  .type-select {
    display: block;
  }
}

textarea {
  font-family: ui-monospace, Menlo, monospace;
}
</style>

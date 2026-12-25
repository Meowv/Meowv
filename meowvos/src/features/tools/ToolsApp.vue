<script setup lang="ts">
import {
  computed,
  ref,
  shallowRef,
  reactive,
  nextTick,
  onBeforeUnmount,
  onMounted,
  watch,
  type Component,
} from 'vue';
import type { Delivery } from './index';
import type { ShallowRef } from 'vue';
import TaskSwitch from './components/TaskSwitch.vue';
import { UiIcon } from '@/shared/icons';
import { useWindowCommands } from '@/shared/windows/commands';
import type { Translate } from '@/i18n';
import { catalog, categories, search, type Tool } from './catalog';
import './styles/tools.css';
const props = defineProps<{
  t: Translate;
  inbox?: ShallowRef<Delivery | undefined>;
  register: (guard?: () => boolean) => void;
  visible: boolean;
  isForeground?: () => boolean;
}>();
const query = ref(''),
  category = ref(0),
  selected = ref(0),
  loading = ref(false),
  error = ref('');
const input = ref<HTMLInputElement>(),
  grid = ref<HTMLElement>(),
  root = ref<HTMLElement>();
const rows = computed(() => search(query.value, category.value));
type Session = { tool: Tool; view: Component; action: string };
const heavy = shallowRef<Session>(),
  light = shallowRef<Session>(),
  active = ref('');
const current = computed(() => (active.value ? (light.value ?? heavy.value) : undefined));
const drafts = reactive<Record<string, Record<string, string>>>({});
const dirty = reactive(new Set<string>());
const front = computed(() => props.visible && (props.isForeground?.() ?? true));
function close() {
  return !dirty.size || window.confirm('关闭将丢弃工具中未保存的内容，确定关闭？');
}
function unload(e: BeforeUnloadEvent) {
  if (dirty.size) {
    e.preventDefault();
    e.returnValue = true;
  }
}
onMounted(() => {
  props.register(close);
  window.addEventListener('beforeunload', unload);
  input.value?.focus();
});
onBeforeUnmount(() => {
  props.register();
  window.removeEventListener('beforeunload', unload);
});
function focusTile() {
  grid.value?.querySelectorAll('button')[selected.value]?.focus({ preventScroll: true });
}
function back() {
  if (loading.value || pending.value || switching.value) return;
  active.value = '';
  light.value = undefined;
  nextTick(focusTile);
}
const incoming = shallowRef<File>();
const pending = shallowRef<Session>();
const switching = shallowRef<{ tool: Tool; action: string; file?: File }>();
function choose(choice: 'cancel' | 'return' | 'discard') {
  const request = switching.value;
  switching.value = undefined;
  if (!request) return;
  if (choice === 'discard') void open(request.tool, request.action, request.file, true);
  else if (choice === 'return' && heavy.value) {
    light.value = undefined;
    active.value = heavy.value.tool.id;
    nextTick(() => root.value?.focus());
  } else if (!active.value) nextTick(focusTile);
}
function received(success: boolean) {
  incoming.value = undefined;
  if (!pending.value) return;
  if (success) {
    dirty.delete('image');
    heavy.value = pending.value;
    active.value = 'pdf';
  } else {
    dirty.delete('pdf');
    error.value = 'PDF 接收失败，已保留图片。';
  }
  pending.value = undefined;
}
watch(
  () => props.inbox?.value,
  (delivery) => {
    if (!delivery || !props.inbox) return;
    props.inbox.value = undefined;
    const tool = catalog.find((t) => t.id === delivery.target)!;
    if (heavy.value?.tool === tool && !confirm('追加到现有工作区？')) return;
    void open(tool, '', delivery.file);
  },
  { immediate: true },
);
async function handoff(file: File) {
  if (!confirm('将生成的 PDF 交给 PDF 工具后会释放图片工作区，继续吗？')) return;
  if (loading.value || pending.value) return;
  loading.value = true;
  error.value = '';
  const tool = catalog.find((t) => t.id === 'pdf')!;
  try {
    const view = (await tool.load()).default;
    drafts.pdf ??= {};
    incoming.value = file;
    pending.value = { tool, view, action: '' };
  } catch {
    error.value = 'PDF 工具加载失败，已保留图片。';
  } finally {
    loading.value = false;
  }
}
async function open(tool: Tool, action = '', file?: File, discard = false) {
  if (loading.value || pending.value || switching.value) return;
  const previous = heavy.value?.tool.id;
  if (!discard && tool.heavy && previous && previous !== tool.id && dirty.has(previous)) {
    switching.value = { tool, action, file };
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const view = (await tool.load()).default;
    drafts[tool.id] ??= {};
    if (tool.heavy && previous && previous !== tool.id) dirty.delete(previous);
    if (tool.heavy) incoming.value = file;
    const target = tool.heavy ? heavy : light;
    if (tool.heavy) light.value = undefined;
    target.value = { tool, view, action };
    active.value = tool.id;
    await nextTick();
    root.value?.focus();
  } catch {
    error.value = '加载失败，请重新选择工具。';
  } finally {
    loading.value = false;
  }
}
let scroll = 0;
watch([query, category], ([q], [old]) => {
  selected.value = 0;
  if (!old && q) scroll = grid.value?.scrollTop ?? 0;
  nextTick(() => {
    if (grid.value) grid.value.scrollTop = !q && old ? scroll : 0;
  });
});
function key(e: KeyboardEvent) {
  if (!front.value || e.isComposing || e.defaultPrevented) return;
  if (switching.value) {
    if (e.key === 'Escape') {
      choose('cancel');
      e.stopPropagation();
    }
    return;
  }
  if (e.repeat && e.key === 'Enter' && !active.value) {
    e.preventDefault();
    return;
  }
  if (e.key === 'Escape') {
    e.stopPropagation();
    e.preventDefault();
    if (active.value) back();
    else if (query.value) query.value = '';
    return;
  }
  if (active.value || !grid.value) return;
  const tiles = grid.value.querySelectorAll('button');
  if (e.key === 'Enter' && e.target === input.value) {
    e.preventDefault();
    tiles[selected.value]?.click();
    return;
  }
  if (e.target !== input.value && !grid.value.contains(e.target as Node)) return;
  const cols = getComputedStyle(grid.value).gridTemplateColumns.split(' ').length;
  const step: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -cols,
    ArrowDown: cols,
  };
  if (!(e.key in step) || (e.target === input.value && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  selected.value =
    e.target === input.value
      ? 0
      : Math.max(0, Math.min(tiles.length - 1, selected.value + step[e.key]));
  tiles[selected.value]?.focus();
}
const hosted = useWindowCommands(
  () =>
    current.value
      ? [
          {
            id: 'view.tools-back',
            label: props.t('tools.back'),
            section: 'view',
            placement: 'leading',
            icon: 'chevron-left',
            invoke: back,
          },
        ]
      : [
          {
            id: 'view.tools-search',
            section: 'view',
            label: props.t('tools.search'),
            icon: 'search',
            invoke: () => input.value?.focus(),
          },
        ],
  () => active.value,
  () => current.value?.tool.title,
);
</script>
<template>
  <section ref="root" class="toolbox" tabindex="-1" @keydown="key">
    <TaskSwitch v-if="switching && heavy" :name="heavy.tool.title" @choose="choose" />
    <div v-show="!active && !switching" class="directory">
      <label class="finder"
        ><UiIcon name="search" /><input
          ref="input"
          v-model="query"
          type="search"
          :placeholder="t('tools.search')"
      /></label>
      <nav>
        <button
          v-for="(name, i) in categories"
          :key="name"
          :aria-pressed="category === i"
          @click="
            category = i;
            query = '';
          "
        >
          {{ name }}
        </button>
      </nav>
      <small v-if="loading || error" role="status">{{ error || '正在加载…' }}</small>
      <div ref="grid" class="tiles">
        <button
          v-for="({ tool, label, action }, i) in rows"
          :key="label"
          :title="label + (tool.network ? ' · 需要联网' : '')"
          :style="{
            '--tone': ['', '#3479dc', '#8656cf', '#138a82', '#cd671f', '#d74276'][tool.category],
          }"
          @focus="selected = i"
          @click="
            selected = i;
            open(tool, action);
          "
        >
          <span><UiIcon :name="tool.icon" :size="29" /></span>{{ label
          }}<small v-if="dirty.has(tool.id) || heavy?.tool.id === tool.id">继续</small
          ><UiIcon v-if="tool.network" name="globe" :size="13" title="需要联网" />
        </button>
      </div>
      <button v-if="!rows.length" @click="query = ''">无结果，清空搜索</button>
    </div>
    <small v-if="active && (error || pending)" role="status">{{ error || '正在接收 PDF…' }}</small>
    <header v-if="current && !hosted" class="bar">
      <button @click="back"><UiIcon name="chevron-left" :size="16" />目录</button
      ><strong>{{ current.tool.title }}</strong>
    </header>
    <div
      v-for="s in [heavy, light, pending].filter((item): item is Session => !!item)"
      v-show="active === s.tool.id && !switching"
      :key="s.tool.id"
      class="workspace"
    >
      <component
        :is="s.view"
        :id="s.tool.id"
        :draft="drafts[s.tool.id]"
        :incoming="s === pending || (!pending && s === heavy) ? incoming : undefined"
        @received="received"
        @handoff="handoff"
        :action="s.action"
        :shown="!switching && active === s.tool.id"
        :active="front && !switching && active === s.tool.id"
        @dirty="(value: boolean) => (value ? dirty.add(s.tool.id) : dirty.delete(s.tool.id))"
      />
    </div>
  </section>
</template>

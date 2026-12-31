<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref, watch } from 'vue';
import { isLosslessNumber, stringify } from 'lossless-json';

const props = defineProps<{
  value: unknown;
  label: string;
  depth: number;
  path?: string;
  expandToken?: number;
  expandOpen?: boolean;
  filter?: string;
}>();
const emit = defineEmits<{ notice: [string] }>();

const open = ref(props.depth === 0);
watch(
  () => props.expandToken,
  (token) => {
    if (token !== undefined) open.value = !!props.expandOpen;
  },
);

const path = computed(() => {
  if (props.path) return props.path;
  if (/^[A-Za-z_$][\w$]*$/.test(props.label)) return `$${props.depth ? '.' : ''}${props.label}`;
  return `${props.depth ? '' : '$'}[${JSON.stringify(props.label)}]`;
});

const entries = computed(() =>
  props.value !== null && typeof props.value === 'object' && !isLosslessNumber(props.value)
    ? Object.entries(props.value)
    : undefined,
);

function matches(value: unknown, label: string, query: string, depth: number): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (label.toLowerCase().includes(q)) return true;
  if (value === null || typeof value !== 'object' || isLosslessNumber(value)) {
    return (stringify(value) ?? '').toLowerCase().includes(q);
  }
  if (depth > 8) return false;
  return Object.entries(value).some(([k, v]) => matches(v, k, q, depth + 1));
}

const filtered = computed(() => {
  if (!entries.value) return undefined;
  const q = (props.filter ?? '').trim();
  if (!q) return entries.value;
  return entries.value.filter(([k, v]) => matches(v, k, q, 0));
});
const expanded = computed(() => open.value || !!(props.filter ?? '').trim());

const typeLabel = computed(() => {
  if (Array.isArray(props.value)) return defaultT('tools.json.array');
  if (props.value === null) return 'null';
  if (isLosslessNumber(props.value)) return 'number';
  if (typeof props.value === 'object') return defaultT('tools.json.object');
  return typeof props.value === 'string'
    ? 'string'
    : typeof props.value === 'number'
      ? 'number'
      : typeof props.value;
});

function childPath(key: string, parentIsArray: boolean) {
  return parentIsArray || /^\d+$/.test(key)
    ? `${props.path || '$'}[${key}]`
    : /^[A-Za-z_$][\w$]*$/.test(key)
      ? `${props.path || '$'}.${key}`
      : `${props.path || '$'}[${JSON.stringify(key)}]`;
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    emit('notice', defaultT('tools.json.copiedLabel', { label }));
  } catch {
    emit('notice', defaultT('tools.json.copyFailedCheckClipboardPermissions'));
  }
}
function copyValue() {
  return copyText(
    typeof props.value === 'string' ? props.value : (stringify(props.value) ?? ''),
    defaultT('tools.json.value'),
  );
}
</script>

<template>
  <details
    v-if="entries"
    class="jnode"
    :open="expanded"
    @toggle="open = ($event.target as HTMLDetailsElement).open"
  >
    <summary class="node-row">
      <span class="twisty">{{ expanded ? '▾' : '▸' }}</span>
      <span class="node-key">{{ label }}</span>
      <span class="type-badge">{{ typeLabel }}</span>
      <small class="hint">{{ entries.length }} {{ defaultT('tools.json.items') }}</small>
      <span class="node-actions">
        <button
          type="button"
          class="mini-btn"
          @click.stop.prevent="
            copyText(childPath(label, Array.isArray(value)), defaultT('tools.json.path'))
          "
        >
          {{ defaultT('tools.json.copyPath') }}
        </button>
      </span>
    </summary>
    <div v-if="expanded" class="node-children">
      <JsonNode
        v-for="[key, v] in (filtered ?? []).slice(0, 1000)"
        :key="key"
        :label="Array.isArray(value) ? key : key"
        :path="childPath(key, Array.isArray(value))"
        :depth="depth + 1"
        :value="v"
        :expand-token="expandToken"
        :expand-open="expandOpen"
        :filter="filter"
        @notice="emit('notice', $event)"
      />
      <small
        v-if="(filtered ?? []).length > 1000"
        class="hint"
        style="display: block; padding-left: 16px"
      >
        {{ defaultT('tools.json.showingTheFirst1000Items') }}
      </small>
    </div>
  </details>
  <div v-else class="node-row leaf">
    <span class="node-key">{{ label }}</span>
    <span class="type-badge">{{ typeLabel }}</span>
    <span class="leaf-value">{{
      isLosslessNumber(value) ? value.toString() : stringify(value)
    }}</span>
    <span class="node-actions">
      <button type="button" class="mini-btn" @click="copyValue">
        {{ defaultT('tools.json.copyValue') }}
      </button>
      <button type="button" class="mini-btn" @click="copyText(path, defaultT('tools.json.path'))">
        {{ defaultT('tools.json.copyPath') }}
      </button>
    </span>
  </div>
</template>

<style scoped>
.jnode {
  padding-left: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
}
.node-children {
  padding-left: 16px;
  border-left: 1px solid var(--meowv-os-divider);
  margin-left: 8px;
}
.node-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 26px;
  padding: 2px 6px;
  border-radius: 5px;
  user-select: text;
  overflow-wrap: anywhere;
}
.node-row:hover {
  background: var(--meowv-os-hover);
}
summary.node-row {
  cursor: pointer;
  list-style: none;
}
summary.node-row::-webkit-details-marker {
  display: none;
}
.twisty {
  width: 12px;
  color: var(--text-muted);
}
.node-key {
  color: var(--accent);
  font-weight: 500;
}
.leaf .node-key {
  color: var(--text-secondary);
}
.type-badge {
  padding: 0 5px;
  border-radius: 4px;
  background: var(--meowv-os-hover);
  color: var(--text-muted);
  font-size: var(--text-micro-size);
  line-height: 16px;
}
.leaf-value {
  color: light-dark(#136d47, #82d5af);
}
.node-actions {
  display: inline-flex;
  gap: 4px;
  margin-left: auto;
  opacity: 0;
}
.node-row:hover .node-actions,
.node-row:focus-within .node-actions {
  opacity: 1;
}
.mini-btn {
  padding: 1px 6px !important;
  font-size: var(--text-micro-size);
  border: 1px solid var(--meowv-os-divider);
  background: var(--field) !important;
}
@media (pointer: coarse) {
  .node-actions {
    opacity: 1;
  }
}
</style>

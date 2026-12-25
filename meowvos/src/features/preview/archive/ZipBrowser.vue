<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { archiveName } from '@/domain/fileFormats';
import { computed, ref, watch, onBeforeUnmount, nextTick } from 'vue';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { saveAs } from '@/core/files/browser';
import { fileFailure } from '@/domain/file';
import { fileSize } from '../shared/presentation';
import { blockedReason, extractFile, type ArchiveNode, type archiveTree } from './archive';
import FileBadge from '../shared/FileBadge.vue';
const props = defineProps<{ tree: ReturnType<typeof archiveTree>; active: boolean }>();
const emit = defineEmits<{ member: [file: File] }>();
const folder = ref('');
const query = ref('');
const expanded = ref(new Set<string>());
const message = ref('');
const busy = ref(false);
const list = ref<HTMLElement>();
let pending: AbortController | undefined;
onBeforeUnmount(() => pending?.abort());
let previous: HTMLElement | undefined;
watch(
  () => props.active,
  async (active) => {
    if (!active) return;
    await nextTick();
    previous?.focus({ preventScroll: true });
  },
);
const crumbs = computed(() => {
  const parts = folder.value ? folder.value.split('/') : [];
  return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }));
});
const search = computed(() => query.value.toLowerCase().trim());
const rows = computed(() => {
  const result: { node: ArchiveNode; depth: number; reason?: string }[] = [];
  function visit(parent: ArchiveNode, depth: number) {
    for (const node of parent.children) {
      if (!search.value || node.path.toLowerCase().includes(search.value))
        result.push({
          node,
          depth: search.value ? 0 : depth,
          reason: node.entry && blockedReason(node.entry),
        });
      if (!node.entry && (search.value || expanded.value.has(node.path))) visit(node, depth + 1);
    }
  }
  visit(!search.value && folder.value ? props.tree.nodes.get(folder.value)! : props.tree.root, 0);
  return result;
});
watch([folder, search], () => {
  pending?.abort();
  if (list.value) list.value.scrollTop = 0;
  message.value = '';
});
function go(path: string) {
  folder.value = path;
  query.value = '';
}
function toggle(path: string) {
  if (!expanded.value.delete(path)) expanded.value.add(path);
}
async function open(node: ArchiveNode, event: MouseEvent, save = false) {
  if (!node.entry) return go(node.path);
  if (busy.value || !props.active || blockedReason(node.entry)) return;
  const entry = node.entry;
  pending = new AbortController();
  const { signal } = pending;
  previous = event.currentTarget as HTMLElement;
  busy.value = true;
  message.value = '';
  try {
    if (save) {
      // 在点击的同步调用链打开系统另存为，仅在完整校验后才写入。
      const result = await saveAs(() => extractFile(entry, signal), node.name, signal);
      message.value = t(
        result.status === 'saved' ? 'preview.archiveSaved' : 'preview.archiveDownload',
      );
    } else {
      const file = await extractFile(entry, signal);
      if (!signal.aborted && props.active) emit('member', file);
    }
  } catch (reason) {
    if (!signal.aborted && fileFailure(reason).code !== 'cancelled')
      message.value = t(save ? 'preview.archiveSaveError' : 'preview.archiveReadError');
  } finally {
    busy.value = false;
    pending = undefined;
  }
}
</script>
<template>
  <section class="archive">
    <header>
      <nav :aria-label="t('preview.archivePath')" class="desktop-scrollbar">
        <button
          :aria-label="t('preview.archiveUp')"
          :disabled="!folder && !search"
          @click="go(search ? folder : (crumbs.at(-2)?.path ?? ''))"
        >
          <UiIcon name="chevron-left" :size="16" />
        </button>
        <button @click="go('')">{{ t('preview.archive') }}</button>
        <template v-for="part in crumbs" :key="part.path"
          ><UiIcon name="chevron-right" :size="14" /><button @click="go(part.path)">
            <bdi>{{ part.name }}</bdi>
          </button></template
        >
      </nav>
      <input
        v-model="query"
        type="search"
        maxlength="256"
        :aria-label="t('preview.archiveSearch')"
        :placeholder="t('preview.archiveSearch')"
        @keydown.esc="query = escapeSearch($event, query)"
      />
    </header>
    <div class="listing desktop-scrollbar" ref="list">
      <p v-if="!rows.length">
        {{
          t(search ? 'preview.noResults' : folder ? 'preview.emptyFolder' : 'preview.emptyArchive')
        }}
      </p>
      <ul v-else>
        <li
          v-for="{ node, depth, reason } in rows"
          :key="node.path"
          :style="{ paddingInlineStart: 'min(' + Math.min(depth, 6) * 14 + 'px, 16cqi)' }"
        >
          <button
            v-if="!search && !node.entry && node.children.length"
            class="icon"
            :aria-expanded="expanded.has(node.path)"
            :aria-label="t('preview.archiveToggle', { name: node.name })"
            @click="toggle(node.path)"
          >
            <UiIcon :name="expanded.has(node.path) ? 'chevron-down' : 'chevron-right'" :size="16" />
          </button>
          <span v-else class="spacer"></span>
          <button
            class="item"
            :disabled="!!node.entry && (busy || !!reason || archiveName(node.name))"
            :title="node.path"
            @click="open(node, $event)"
          >
            <FileBadge v-if="node.entry" :name="node.name" />
            <UiIcon v-else name="folder" class="folder" :size="24" />
            <span class="label"
              ><bdi>{{ node.name }}</bdi>
              <small v-if="search && node.path !== node.name"
                ><bdi>{{ node.path }}</bdi></small
              >
              <small v-if="reason">{{ t('preview.' + reason) }}</small>
              <small v-else-if="node.entry && archiveName(node.name)">{{
                t('preview.archiveNested')
              }}</small>
            </span>
          </button>
          <span class="size">{{
            node.entry
              ? fileSize(node.entry.uncompressedSize)
              : t('preview.archiveItems', { count: node.children.length })
          }}</span>
          <button
            v-if="node.entry"
            class="icon"
            :disabled="busy || !!reason"
            :aria-label="t('preview.extract', { name: node.name })"
            :title="t('preview.extract', { name: node.name })"
            @click="open(node, $event, true)"
          >
            <UiIcon :name="reason ? 'lock' : 'download'" :size="18" /></button
          ><span v-else class="spacer"></span>
        </li>
      </ul>
    </div>
    <footer role="status">
      <span>{{
        busy ? t('preview.loading') : message || t('preview.archiveItems', { count: rows.length })
      }}</span>
      <button v-if="busy" class="meowv-os-secondary-button" @click="pending?.abort()">
        {{ t('preview.archiveCancel') }}
      </button>
      <span v-if="tree.blocked">{{ t('preview.archiveSkipped', { count: tree.blocked }) }}</span>
    </footer>
  </section>
</template>
<style scoped>
.archive {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-size: 13px;
  background: var(--surface);
}
header,
nav,
footer,
li,
.item {
  display: flex;
  align-items: center;
  gap: 8px;
}
header,
footer {
  padding: 8px 12px;
  flex-wrap: wrap;
}
header,
li {
  border-bottom: 1px solid var(--meowv-os-divider);
}
nav {
  overflow: auto;
  flex: 1 1 160px;
  min-width: 0;
  gap: 2px;
}
nav > * {
  flex: none;
}
button,
input {
  border-radius: 8px;
  min-height: 30px;
}
button {
  display: flex;
  align-items: center;
  justify-content: center;
}
button:disabled {
  cursor: default;
}
nav button {
  padding: 4px 6px;
  max-width: 18em;
}
nav bdi {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
input {
  width: 14em;
  max-width: 100%;
  background: var(--meowv-os-hover);
  padding: 5px 9px;
}
.listing {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 10px;
}
ul {
  padding: 0;
  margin: 0;
  list-style: none;
}
li {
  gap: 4px;
  padding: 6px 0;
}
li:hover,
nav button:enabled:hover,
.icon:enabled:hover {
  background: var(--meowv-os-hover);
}
.icon,
.spacer {
  width: 30px;
  flex: none;
}
.icon:disabled,
nav button:disabled {
  opacity: 0.45;
}
.item {
  flex: 1;
  min-width: 0;
  text-align: start;
  justify-content: start;
  font-size: 14px;
}
.folder {
  color: var(--meowv-os-accent);
  margin-inline: 9px;
  flex: none;
}
.label {
  display: grid;
  gap: 3px;
  min-width: 0;
  overflow-wrap: anywhere;
}
small,
.size,
footer {
  font-size: 12px;
  color: var(--text-muted);
}
.size {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
footer {
  border-top: 1px solid var(--meowv-os-divider);
  justify-content: space-between;
}
p {
  padding: 18px;
  text-align: center;
}
@media (pointer: coarse) {
  button {
    min-height: 44px;
  }
  .icon,
  .spacer {
    width: 40px;
  }
}
</style>

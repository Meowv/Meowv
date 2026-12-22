<script setup lang="ts" generic="T">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import { defaultT } from '@/i18n';
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import type { useDocuments } from './useDocuments';
import type { WindowFiles } from '@/contracts/files';
import { AppIcon, UiIcon } from '@/shared/icons';
import type { AppIconName } from '@/shared/icons/types';
import EditorMenu from './EditorMenu.vue';
import type { EditorFileAction } from './editorMenu';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import {
  useWindowCommands,
  windowCommandButton,
  type WindowCommand,
} from '@/shared/windows/commands';

const SIDEBAR_COMMAND = 'view.toggle-sidebar';
const props = defineProps<{
  docs: ReturnType<typeof useDocuments<T>>;
  files: WindowFiles;
  icon: AppIconName;
  name: string;
  visible?: boolean;
  isForeground?: () => boolean;
  fileActions?: readonly EditorFileAction[];
  exportActions?: readonly EditorFileAction[];
  viewCommands?: readonly WindowCommand[];
}>();
const emit = defineEmits<{ create: [] }>();
const { current, list, sidebar, busy, status, failed, blocked, saveActions } = props.docs;
const root = ref<HTMLElement>();
const compact = ref(true);
const menuCompact = ref(false);
const showSidebar = computed(() => sidebar.value ?? (!compact.value && list.value.length > 0));
const drawerOpen = computed(() => compact.value && showSidebar.value);
const sidebarId = useId();
const toggle = ref<HTMLButtonElement>();
const listPanel = ref<HTMLElement>();
const sidebarMounted = useSidebarPresence(showSidebar, listPanel);
const listScroll = ref<HTMLElement>();
let savedScroll = 0;
const fileBar = ref<HTMLElement>();
let frame: HTMLElement | null = null;
const search = ref<HTMLInputElement>();
let returnToToggle = false;
function closeSidebar() {
  returnToToggle = true;
  sidebar.value = false;
}
function toggleSidebar() {
  if (showSidebar.value) closeSidebar();
  else sidebar.value = true;
}
function onSidebarEscape(event: KeyboardEvent) {
  if (!isPopupEscape(event) || !showSidebar.value || props.isForeground?.() === false) return;
  // 窄窗抽屉覆盖内容，从工具栏按键也能退出；宽窗保留侧栏本身的 Escape。
  if (
    !drawerOpen.value &&
    !(event.target instanceof Node && listPanel.value?.contains(event.target))
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  closeSidebar();
}
watch(showSidebar, (open) => {
  if (!open && listScroll.value) savedScroll = listScroll.value.scrollTop;
});
watch(
  showSidebar,
  (open) => {
    if (open && listScroll.value) listScroll.value.scrollTop = savedScroll;
    const target =
      open && drawerOpen.value
        ? search.value
        : !open && returnToToggle
          ? (windowCommandButton(frame, SIDEBAR_COMMAND) ?? toggle.value)
          : undefined;
    returnToToggle = false;
    if (target && props.isForeground?.() !== false && !target.closest('[inert]'))
      restorePopupFocus(target);
  },
  { flush: 'post' },
);
watch(root, (el, _, cleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (!width) return;
    menuCompact.value = width <= 820;
    const next = width <= 820;
    if (next !== compact.value) {
      // 只在折叠真的让当前焦点消失时主动归焦，缩放不打断其它编辑域。
      if (next && showSidebar.value && listPanel.value?.contains(document.activeElement))
        returnToToggle = true;
      if (sidebar.value) sidebar.value = undefined;
    }
    compact.value = next;
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
function fileActions(includeExports: boolean, includeRename = false): EditorFileAction[] {
  const shared: EditorFileAction[] = [
    {
      id: 'new',
      label: defaultT('documents.newFile'),
      icon: 'file-text',
      disabled: busy.value,
      run: () => emit('create'),
    },
    {
      id: 'open',
      label: defaultT('files.pick'),
      icon: 'folder',
      disabled: busy.value,
      run: () => void props.files.pick(),
    },
  ];
  if (props.fileActions?.length)
    shared.push(
      ...props.fileActions.map((row, index) => ({ ...row, divider: index === 0 || row.divider })),
    );
  if (!current.value) return shared;
  shared.push({
    id: 'auto-write',
    label: defaultT('documents.autoWrite'),
    checkbox: true,
    checked: props.docs.autoWrite.value,
    disabled: busy.value || !props.docs.writable.value,
    run: () => {
      props.docs.autoWrite.value = !props.docs.autoWrite.value;
    },
  });
  if (includeRename)
    shared.push({
      id: 'rename',
      label: defaultT('documents.rename'),
      icon: 'rename',
      disabled: busy.value,
      run: () => void props.docs.rename(),
    });
  if (failed.value)
    shared.push({
      id: 'duplicate',
      label: defaultT('documents.saveCopy'),
      icon: 'copy',
      divider: true,
      run: () => void props.docs.duplicate(),
    });
  shared.push(
    ...saveActions.value.map((action, index): EditorFileAction => ({
      id: 'save-' + action.label,
      label: defaultT(action.label),
      icon: 'backup',
      disabled: busy.value || blocked.value,
      divider: !failed.value && index === 0,
      run: () => void props.docs.save(action.as),
    })),
  );
  const doc = current.value;
  shared.push({
    id: 'checkpoint',
    label: defaultT('documents.snapshot'),
    divider: true,
    disabled: busy.value || blocked.value,
    run: props.docs.checkpoint,
  });
  doc.history?.forEach((point, i) => {
    const stamp = doc.historyDates?.[i];
    shared.push({
      id: 'restore-' + i,
      label: defaultT('documents.restoreCopy', {
        time: stamp ? new Date(stamp).toLocaleString() : String(i + 1),
      }),
      disabled: busy.value || blocked.value,
      run: () => void props.docs.add(point, defaultT('documents.copyTitle', { title: doc.title })),
    });
  });
  if (includeExports && props.exportActions?.length)
    shared.push(
      ...props.exportActions.map((row, index) => ({ ...row, divider: index === 0 || row.divider })),
    );
  return shared;
}
const menuActions = computed(() => fileActions(menuCompact.value));
function openFileAction(action: EditorFileAction) {
  // 本窗口的文件按钮是配置/导出面板的就地回焦点；外层菜单正在退出。
  const anchor = fileBar.value?.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
  if (anchor && !action.disabled) action.run(anchor);
}
const inWindow = useWindowCommands(
  () => [
    ...fileActions(true, true).map((action): WindowCommand => ({
      id: 'file.document-' + action.id,
      section: 'file',
      label:
        action.id === 'new' ? defaultT('documents.create', { name: props.name }) : action.label,
      icon: action.icon,
      enabled: !action.disabled,
      invoke: () => openFileAction(action),
    })),
    {
      id: SIDEBAR_COMMAND,
      section: 'view',
      label: defaultT(showSidebar.value ? 'documents.hideList' : 'documents.showList'),
      icon: 'layout-sidebar',
      placement: 'leading',
      expanded: showSidebar.value,
      controls: showSidebar.value ? sidebarId : undefined,
      invoke: toggleSidebar,
    },
    ...(props.viewCommands ?? []),
  ],
  () => `${current.value?.id ?? ''}:${props.docs.activation.value}`,
  () => current.value?.title,
);
onMounted(() => {
  frame = inWindow ? (root.value?.closest<HTMLElement>('[data-window-frame]') ?? null) : null;
  frame?.addEventListener('keydown', onSidebarEscape);
});
onBeforeUnmount(() => frame?.removeEventListener('keydown', onSidebarEscape));
function chooseFile(id: string, trigger: HTMLElement) {
  const action =
    menuActions.value.find((row) => row.id === id) ??
    props.exportActions?.find((row) => row.id === id);
  if (action && !action.disabled) action.run(trigger);
}
const query = ref('');
const filtered = computed(() =>
  list.value.filter((d) => d.title.toLowerCase().includes(query.value.trim().toLowerCase())),
);
</script>
<template>
  <section
    ref="root"
    class="doc-window"
    :data-editor="icon"
    @keydown.capture="docs.keys"
    @keydown.esc="onSidebarEscape"
    @dragover="files.drop"
    @drop="files.drop"
    @wheel.stop
  >
    <header ref="fileBar" class="file-toolbar">
      <button
        v-if="!inWindow"
        ref="toggle"
        type="button"
        :aria-label="defaultT('documents.list')"
        :aria-expanded="showSidebar"
        :aria-controls="showSidebar ? sidebarId : undefined"
        @click="toggleSidebar"
      >
        <UiIcon name="layout-sidebar" :size="18" />
      </button>
      <EditorMenu
        :label="defaultT('files.menu')"
        :entries="menuActions"
        :visible="visible"
        :is-foreground="isForeground"
        @select="chooseFile"
      />
      <template v-if="!menuCompact">
        <button :disabled="busy" @click="emit('create')">{{ defaultT('documents.new') }}</button>
        <button :disabled="busy" @click="files.pick()">{{ defaultT('files.open') }}</button>
        <slot name="quick-open" />
      </template>
      <slot name="open" />
      <button
        v-if="current && !inWindow"
        class="doc-title truncate"
        :title="defaultT('documents.rename')"
        @click="docs.rename"
      >
        {{ current.title }}
      </button>
      <span v-else class="spacer" />
      <button
        v-if="current && inWindow"
        type="button"
        :disabled="busy"
        :aria-label="defaultT('documents.rename')"
        :title="defaultT('documents.rename')"
        @click="docs.rename"
      >
        <UiIcon name="rename" :size="18" />
      </button>
      <small
        v-if="status || blocked"
        class="file-status"
        :class="{ failed: failed || blocked }"
        :title="
          [
            blocked ? defaultT('documents.blocked') : status,
            defaultT('documents.browserOnly'),
          ].join(' ')
        "
        role="status"
      >
        <UiIcon v-if="failed || blocked" name="info" :size="15" />
        <span class="truncate">{{ blocked ? defaultT('documents.blocked') : status }}</span>
      </small>
      <template v-if="current && !menuCompact">
        <button v-if="failed" @click="docs.duplicate">{{ defaultT('documents.saveCopy') }}</button>
        <button
          v-for="action in saveActions"
          :key="action.label"
          :disabled="busy || blocked"
          @click="docs.save(action.as)"
        >
          {{ defaultT(action.label) }}
        </button>
        <slot name="export">
          <EditorMenu
            v-if="exportActions?.length"
            :label="defaultT('documents.export')"
            icon="download"
            :entries="exportActions"
            :visible="visible"
            :is-foreground="isForeground"
            @select="chooseFile"
          />
        </slot>
      </template>
      <slot name="auxiliary" />
    </header>
    <div class="doc-row">
      <Transition name="sidebar-scrim">
        <button
          v-if="drawerOpen"
          class="dismiss"
          :aria-label="defaultT('common.hideSidebar')"
          tabindex="-1"
          @click="closeSidebar"
        />
      </Transition>
      <aside
        v-if="sidebarMounted"
        :data-sidebar-motion="compact ? 'drawer' : 'inline'"
        :inert="!showSidebar || undefined"
        :id="sidebarId"
        ref="listPanel"
      >
        <input
          ref="search"
          v-model="query"
          type="search"
          :placeholder="defaultT('documents.search')"
        />
        <div ref="listScroll" class="doc-list">
          <button
            v-for="item in filtered"
            :key="item.id"
            :disabled="busy"
            :aria-current="item.id === current?.id"
            @click="docs.select(item)"
          >
            <strong class="truncate">{{ item.title }}</strong><small>{{
              new Date(item.updatedAt).toLocaleString()
            }}</small>
          </button>
          <small v-if="!filtered.length">{{
            query ? defaultT('documents.noMatches') : defaultT('documents.empty')
          }}</small>
        </div>
        <div v-if="current" class="doc-actions">
          <button @click="docs.rename">{{ defaultT('documents.rename') }}</button><button
            @click="docs.duplicate"
          >
            {{ defaultT('documents.copy') }}</button
          ><button @click="docs.remove">{{ defaultT('documents.delete') }}</button>
        </div>
      </aside>
      <main :inert="drawerOpen || undefined">
        <div v-if="!current" class="welcome">
          <AppIcon :name="icon" size="80px" />
          <h2>{{ name }}</h2>
          <slot name="intro" />
          <small>{{ defaultT('documents.browserOnly') }}</small>
          <div class="welcome-actions">
            <button class="primary" :disabled="busy" @click="$emit('create')">
              {{ defaultT('documents.create', { name }) }}
            </button>
            <slot name="welcome-actions" />
            <button :disabled="busy" @click="files.pick()">{{ defaultT('files.pick') }}</button>
          </div>
        </div>
        <slot v-else />
      </main>
    </div>
  </section>
</template>
<style scoped>
.doc-window {
  height: 100%;
  display: flex;
  flex-direction: column;
  font-size: var(--text-control-size);
  color: var(--text);
  container-type: inline-size;
  overflow: hidden;
}
.doc-row,
header,
.doc-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}
header,
:deep(.doc-tools) {
  display: flex;
  align-items: center;
  padding: 4px var(--space-3);
  gap: var(--space-1);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.file-toolbar {
  flex: none;
  min-width: 0;
  min-height: 41px;
  white-space: nowrap;
}
.file-toolbar > :not(.doc-title, .spacer, .file-status, [hidden]) {
  flex: none;
}
.file-toolbar > :is(button, select),
.file-toolbar :deep(.editor-menu-trigger),
:deep(.doc-tools :is(button, select)) {
  min-inline-size: var(--control-size-compact);
  min-block-size: var(--control-size-compact);
}
:deep(.editor-group) {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: none;
}
:deep(.editor-group + .editor-group) {
  border-inline-start: 1px solid var(--meowv-os-divider);
  margin-inline-start: var(--space-1);
  padding-inline-start: var(--space-2);
}
:deep(.editor-zoom) {
  position: absolute;
  inset-inline-end: var(--space-3);
  inset-block-end: var(--space-3);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control);
  background: var(--surface);
  box-shadow: var(--tile-shadow);
  font-size: var(--text-caption-size);
  font-variant-numeric: tabular-nums;
}
:deep(.editor-zoom button) {
  min-inline-size: var(--control-size-compact);
  min-block-size: var(--control-size-compact);
  padding: 0 6px;
  border-radius: var(--radius-control-compact);
}
:deep(.editor-zoom button:hover:not(:disabled)) {
  background-color: var(--meowv-os-hover);
}
:deep(.editor-zoom button:focus-visible) {
  background-color: var(--meowv-os-focus);
}
:deep(.editor-zoom button:disabled) {
  opacity: 0.45;
}
:deep(.editor-zoom span) {
  min-inline-size: 4ch;
  text-align: center;
}
.file-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  max-inline-size: min(27%, 214px);
  min-inline-size: 0;
  flex: 0 1 auto;
}
.file-status svg {
  flex: none;
}
.doc-row {
  align-items: stretch;
  gap: 0;
  flex: 1;
  min-height: 0;
  position: relative;
}
aside,
main {
  min-height: 0;
  display: flex;
  flex-direction: column;
}
aside {
  --panel-width: 215px;
  width: var(--panel-width);
  flex: none;
  padding: 12px;
  gap: 10px;
  background: var(--meowv-os-tile);
  border-right: 1px solid var(--meowv-os-divider);
}
main {
  flex: 1;
  min-width: 0;
  background: var(--surface);
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
.doc-list {
  flex: 1;
  overflow: auto;
}
.doc-list button {
  display: grid;
  gap: 5px;
  text-align: left;
  width: 100%;
  padding: 10px;
  grid-template-columns: minmax(0, 1fr);
}
small {
  color: var(--text-muted);
  font-size: var(--text-caption-size);
}
.failed {
  color: var(--meowv-os-danger);
}
.doc-title,
.spacer {
  flex: 1;
  min-width: 0;
  font-weight: 600;
}
button,
input,
header :deep(select),
header :deep(button),
:deep(.doc-tools :is(button, select)) {
  padding: 6px 8px;
  border-radius: var(--radius-control-compact);
}
input,
header :deep(select),
:deep(.doc-tools select) {
  background: var(--meowv-os-input-bg);
  max-width: 100%;
}
button:hover:not(:disabled),
header :deep(button:hover:not(:disabled)),
button[aria-current='true'],
button[aria-expanded='true'][aria-haspopup='menu'],
:deep(.doc-tools button:hover:not(:disabled)),
:deep(.doc-tools button[aria-pressed='true']) {
  background: var(--meowv-os-selected);
}
button:disabled,
header :deep(button:disabled),
:deep(.doc-tools button:disabled) {
  opacity: 0.45;
}
.welcome {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: safe center;
  gap: 16px;
  flex-direction: column;
  overflow: auto;
  padding: 18px;
  text-align: center;
}
.welcome h2 {
  font-size: 22px;
  font-weight: var(--font-weight-semibold);
}
.welcome-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.welcome > small {
  color: var(--text-muted);
}
.welcome button {
  padding: 8px 14px;
}
.primary {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
@container (max-width:820px) {
  .dismiss {
    position: absolute;
    inset: 0;
    z-index: 1;
    background: #0002;
    border-radius: 0;
  }
  aside {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--surface);
    z-index: 2;
    box-shadow: 4px 0 20px #0001;
  }
  .file-toolbar,
  :deep(.doc-tools) {
    padding-inline: var(--space-2);
  }
}
@media (pointer: coarse) {
  .file-toolbar {
    padding-block: 1px;
  }
  .file-toolbar > :is(button, select),
  .file-toolbar :deep(.editor-menu-trigger),
  :deep(.doc-tools :is(button, select)),
  :deep(.editor-zoom button) {
    min-inline-size: var(--control-size-touch);
    min-block-size: var(--control-size-touch);
  }
}
:is(button, input):focus-visible:not(:disabled),
header :deep(:is(button, select):focus-visible:not(:disabled)),
:deep(.doc-tools :is(button, select):focus-visible:not(:disabled)) {
  background-color: var(--meowv-os-focus);
}
</style>

<script setup lang="ts" generic="T">
import { defaultT } from '@/i18n';
import { computed, ref, useId, watch } from 'vue';
import type { useDocuments } from './useDocuments';
import type { WindowFiles } from '@/contracts/files';
import { AppIcon, UiIcon } from '@/shared/icons';
import type { AppIconName } from '@/shared/icons/types';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
const props = defineProps<{
  docs: ReturnType<typeof useDocuments<T>>;
  files: WindowFiles;
  icon: AppIconName;
  name: string;
}>();
defineEmits<{ create: [] }>();
const { current, list, sidebar, busy, status, failed, blocked, saveActions } = props.docs;
const root = ref<HTMLElement>();
const compact = ref(true);
const showSidebar = computed(() => sidebar.value ?? !compact.value);
const drawerOpen = computed(() => compact.value && showSidebar.value);
const sidebarId = useId();
const toggle = ref<HTMLButtonElement>();
const listPanel = ref<HTMLElement>();
const search = ref<HTMLInputElement>();
let returnToToggle = false;
function closeSidebar() {
  returnToToggle = true;
  sidebar.value = false;
}
function onSidebarEscape(event: KeyboardEvent) {
  if (!isPopupEscape(event) || !showSidebar.value) return;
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
watch(
  showSidebar,
  (open) => {
    const target =
      open && drawerOpen.value ? search.value : !open && returnToToggle ? toggle.value : undefined;
    returnToToggle = false;
    if (target && !target.closest('[inert]')) restorePopupFocus(target);
  },
  { flush: 'post' },
);
watch(root, (el, _, cleanup) => {
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (!width) return;
    const next = width <= 820;
    if (next !== compact.value && sidebar.value) sidebar.value = undefined;
    compact.value = next;
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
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
    <header>
      <button
        ref="toggle"
        :aria-label="defaultT('documents.list')"
        :aria-expanded="showSidebar"
        :aria-controls="showSidebar ? sidebarId : undefined"
        @click="showSidebar ? closeSidebar() : (sidebar = true)"
      >
        <UiIcon name="layout-sidebar" :size="17" />
      </button>
      <button :disabled="busy" @click="$emit('create')">{{ defaultT('documents.new') }}</button>
      <button :disabled="busy" @click="files.pick()">{{ defaultT('files.open') }}</button>
      <slot name="open" />
      <button
        v-if="current"
        class="doc-title truncate"
        :title="defaultT('documents.rename')"
        @click="docs.rename"
      >
        {{ current.title }}
      </button>
      <span v-else class="spacer" />
      <small
        :class="{ failed: failed || blocked }"
        :title="defaultT('documents.browserOnly')"
        role="status"
        >{{ blocked ? defaultT('documents.blocked') : status }}</small
      >
      <template v-if="current">
        <button v-if="failed" @click="docs.duplicate">{{ defaultT('documents.saveCopy') }}</button>
        <button
          v-for="action in saveActions"
          :key="action.label"
          :disabled="busy || blocked"
          @click="docs.save(action.as)"
        >
          {{ defaultT(action.label) }}
        </button>
        <slot name="export" />
      </template>
    </header>
    <div class="doc-row">
      <button
        v-if="drawerOpen"
        class="dismiss"
        :aria-label="defaultT('common.hideSidebar')"
        tabindex="-1"
        @click="closeSidebar"
      />
      <aside v-if="showSidebar" :id="sidebarId" ref="listPanel">
        <input
          ref="search"
          v-model="query"
          type="search"
          :placeholder="defaultT('documents.search')"
        />
        <div class="doc-list">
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
          <div>
            <button class="primary" :disabled="busy" @click="$emit('create')">
              {{ defaultT('documents.create', { name }) }}
            </button>
            <button @click="files.pick()">{{ defaultT('files.pick') }}</button><button
              @click="files.recent()"
            >
              {{ defaultT('files.recent') }}
            </button>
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
  padding: 7px 10px;
  gap: 4px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--meowv-os-divider);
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
  width: 215px;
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
  min-width: 55px;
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
button:hover,
header :deep(button:hover),
button[aria-current='true'],
button[aria-expanded='true'],
:deep(.doc-tools button:hover),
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
  font-weight: 650;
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
  header {
    gap: 1px;
    padding: 4px;
  }
  header small {
    max-width: 115px;
  }
  button {
    padding: 5px;
  }
}
:is(button, input):focus-visible:not(:disabled),
header :deep(:is(button, select):focus-visible:not(:disabled)),
:deep(.doc-tools :is(button, select):focus-visible:not(:disabled)) {
  background-color: var(--meowv-os-focus);
}
</style>

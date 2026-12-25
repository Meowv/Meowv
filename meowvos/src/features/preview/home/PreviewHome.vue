<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { PreviewWindowFiles, RecentFileItem } from '@/contracts/files';
import { defaultT as t } from '@/i18n';
import { AppIcon, UiIcon } from '@/shared/icons';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import FileBadge from '../shared/FileBadge.vue';
import { displayName, fileSize } from '../shared/presentation';

const props = defineProps<{ files: PreviewWindowFiles; foreground: boolean }>();
const grid = useLocalPreference('preview-grid', true, (v) => typeof v === 'boolean');
const rows = shallowRef<RecentFileItem[]>([]);
const query = ref('');
const search = ref<HTMLInputElement>();
function clearSearch() {
  query.value = '';
  search.value?.focus({ preventScroll: true });
}
const initialFocus = ref<HTMLElement>();
const pending = ref(false);
const slow = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
function stopLoading() {
  clearTimeout(timer);
  pending.value = false;
  slow.value = false;
}
const failed = ref(false);
const busy = ref(false);
const date = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const filtered = computed(() =>
  rows.value.filter((row) => row.name.toLowerCase().includes(query.value.trim().toLowerCase())),
);
let version = 0;
let disposed = false;
async function refresh() {
  const token = ++version;
  const actions = props.files.recentFiles;
  if (!actions) return;
  stopLoading();
  if (!rows.value.length) {
    pending.value = true;
    timer = setTimeout(() => {
      slow.value = true;
    }, 200);
  }
  try {
    const items = await actions.list();
    if (token !== version) return;
    rows.value = items.map((row) => ({ ...row, name: displayName(row.name) }));
    failed.value = false;
  } catch {
    if (token === version) {
      failed.value = true;
    }
  } finally {
    if (token === version) {
      stopLoading();
      await nextTick();
      if (initialFocus.value && document.activeElement === initialFocus.value)
        initialFocus.value.querySelector<HTMLElement>('.meowv-os-primary-button')?.focus();
    }
  }
}
watch(
  () => [props.files.recentFiles, props.foreground, props.files.recentFiles?.revision] as const,
  ([actions, active], previous) => {
    if (actions !== previous?.[0]) {
      rows.value = [];
      query.value = '';
      failed.value = false;
    }
    stopLoading();
    version++;
    if (active) void refresh();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  stopLoading();
  disposed = true;
  version++;
});
async function reopen(row: RecentFileItem) {
  const actions = props.files.recentFiles;
  if (busy.value || !actions || !props.foreground) return;
  if (!row.canReopen) return props.files.pick();
  busy.value = true;
  const current = () => !disposed && props.foreground && props.files.recentFiles === actions;
  try {
    const result = await actions.open(row.id, current);
    if (current() && result !== 'opened') await refresh();
  } catch {
    if (current()) failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="home desktop-scrollbar" tabindex="-1" ref="initialFocus">
    <p v-if="slow" role="status">{{ t('preview.loading') }}</p>
    <div v-else-if="!pending && !rows.length" class="intro">
      <AppIcon name="preview" :size="80" class="welcome-icon" />
      <div>
        <h2>{{ t('preview.welcome') }}</h2>
        <p>{{ t('preview.dropHint') }}</p>
      </div>
      <button type="button" class="meowv-os-primary-button" @click="files.pick()">
        {{ t('preview.pick') }}
      </button>
    </div>
    <p v-if="failed" role="alert">
      {{ t('files.storage') }}
      <button class="meowv-os-secondary-button" @click="refresh">{{ t('preview.retry') }}</button>
    </p>
    <section v-if="rows.length">
      <header>
        <h3>{{ t('files.recent') }}</h3>
        <label
          ><UiIcon name="search" :size="15" /><input
            ref="search"
            v-model="query"
            @keydown.esc="query = escapeSearch($event, query)"
            type="search"
            :placeholder="t('preview.search')"
            :aria-label="t('preview.search')"
        /></label>
        <div class="modes">
          <button
            v-for="mode in [true, false]"
            :key="String(mode)"
            type="button"
            :aria-pressed="grid === mode"
            :aria-label="t(mode ? 'preview.grid' : 'preview.list')"
            :title="t(mode ? 'preview.grid' : 'preview.list')"
            @click="grid = mode"
          >
            <UiIcon :name="mode ? 'layout-grid' : 'list'" :size="17" />
          </button>
        </div>
        <button class="meowv-os-primary-button" @click="files.pick()">
          {{ t('preview.pick') }}
        </button>
      </header>
      <p v-if="!filtered.length" role="status">
        {{ t('preview.noResults') }}
        <button class="meowv-os-secondary-button" @click="clearSearch">
          {{ t('preview.clearSearch') }}
        </button>
      </p>
      <ul :class="{ tiles: grid }" :aria-busy="busy">
        <li v-for="row in filtered" :key="row.id">
          <button type="button" :disabled="busy" @click="reopen(row)" :title="row.name">
            <FileBadge :name="row.name" />
            <bdi>{{ row.name }}</bdi>
            <span>{{ fileSize(row.size) }}</span>
            <time>{{ date.format(row.lastOpenedAt) }}</time>
            <small v-if="!row.canReopen">{{ t('files.reselect') }}</small>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
<style scoped>
.home {
  display: flex;
  flex-direction: column;
  overflow: auto;
  container-type: inline-size;
  padding: clamp(16px, 4%, 40px);
  color: var(--text);
}
.intro {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  flex-direction: column;
  margin: auto;
  gap: 16px;
  padding: 20px 0;
}
h2,
h3,
p {
  margin: 0;
}
h2 {
  font-size: var(--text-title-size);
  line-height: 1.3;
  font-weight: 600;
}
h3 {
  font-size: var(--text-title-size);
  font-weight: 600;
  margin-inline-end: auto;
}
p {
  font-size: var(--text-body-size);
  line-height: 1.5;
  color: var(--text-secondary);
  margin-top: 6px;
}
.intro button {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  padding: 8px 18px;
}
header,
.modes,
label,
.modes button {
  display: flex;
  align-items: center;
}
header {
  gap: 10px;
  margin: 0 0 16px;
  flex-wrap: wrap;
}
label,
.modes {
  padding: 3px;
  border-radius: 9px;
  background: var(--meowv-os-hover);
}
label {
  gap: 5px;
  padding-inline: 9px;
  color: var(--text-secondary);
  height: 32px;
}
label:focus-within {
  background: var(--meowv-os-selected);
  box-shadow: inset 0 0 0 2px var(--meowv-os-accent);
}
input {
  background: none;
  outline: none;
  width: 135px;
  font-size: var(--text-control-size);
  color: var(--text);
}
.modes button {
  justify-content: center;
  width: 32px;
  height: 26px;
  border-radius: 7px;
  color: var(--text-secondary);
}
.modes button[aria-pressed='true'] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 3px #0002;
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
li button {
  width: 100%;
  display: grid;
  align-items: center;
  text-align: start;
  gap: 12px;
  grid-template-columns: auto minmax(0, 1fr) auto minmax(8em, auto) minmax(5em, auto);
  padding: 9px;
  border-radius: 10px;
}
li button:hover,
.modes button:hover {
  background: var(--meowv-os-hover);
}
li button:focus-visible {
  background: var(--meowv-os-selected);
  box-shadow: inset 0 0 0 2px var(--meowv-os-accent);
}
bdi {
  font-size: var(--text-control-size);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
li button > span:not(.badge),
small,
time {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 8px;
}
.tiles li button {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 6px;
}
.tiles .badge {
  width: 60px;
  height: 72px;
  margin-bottom: 5px;
}
.tiles time {
  display: none;
}
@container (max-width:520px) {
  li button {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  time,
  li button > span:not(.badge) {
    display: none;
  }
  header label {
    order: 3;
    width: 100%;
  }
  input {
    flex: 1;
  }
}

@container preview (max-height:420px) {
  .welcome-icon {
    width: 56px !important;
    height: 56px !important;
  }
  .intro {
    padding: 0;
  }
}
@media (pointer: coarse) {
  .modes button {
    width: 44px;
    height: 44px;
  }
}
@media (forced-colors: active) {
  label:focus-within,
  button:focus-visible {
    outline: 2px solid Highlight;
  }
}
</style>

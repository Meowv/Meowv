<script setup lang="ts">
import { activeLocale, intlLocale, defaultT as t } from '@/i18n';
import { escapeSearch } from '../shared/keyboard';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { PreviewWindowFiles, RecentFileItem } from '@/contracts/files';
import { AppIcon, UiIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import FileBadge from '../shared/FileBadge.vue';
import { displayName, fileSize } from '../shared/presentation';

const props = defineProps<{ files: PreviewWindowFiles; foreground: boolean }>();
const grid = useLocalPreference('preview-grid', true, (v) => typeof v === 'boolean');
const rows = shallowRef<RecentFileItem[]>([]);
const query = ref('');
const search = ref<HTMLInputElement>();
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
const mutating = ref(false);
const timeFormat = computed(
  () =>
    new Intl.DateTimeFormat(intlLocale(activeLocale.value), {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
);
const fullDateFormat = computed(
  () =>
    new Intl.DateTimeFormat(intlLocale(activeLocale.value), {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
);
function formatDate(timestamp: number) {
  const value = new Date(timestamp);
  const format = value.getFullYear() === new Date().getFullYear() ? timeFormat : fullDateFormat;
  return format.value.format(value);
}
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
    if (token === version) stopLoading();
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
  if (busy.value || mutating.value || !actions || !props.foreground) return;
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
async function removeRow(id: string) {
  const actions = props.files.recentFiles;
  if (busy.value || mutating.value || !actions || !props.foreground) return;
  mutating.value = true;
  const current = () => !disposed && props.foreground && props.files.recentFiles === actions;
  try {
    const change = await actions.remove(id, current);
    if (change?.count) {
      showToast(t('files.removedRecord'), {
        duration: 8000,
        action: {
          label: t('files.undo'),
          run: () => {
            void change.undo().then(
              (count) => {
                if (count) showToast(t('files.recordsRestored', { count }));
                if (!disposed && props.files.recentFiles === actions) void refresh();
              },
              () => {
                /* 文件中心已提示可见的存储错误。 */
              },
            );
          },
        },
      });
    }
    if (current()) {
      await refresh();
      if (current() && document.activeElement === document.body)
        search.value?.focus({ preventScroll: true });
    }
  } catch {
    if (current()) await refresh();
  } finally {
    if (current()) mutating.value = false;
  }
}
</script>
<template>
  <div class="home desktop-scrollbar" tabindex="-1" ref="initialFocus">
    <p v-if="slow" role="status">{{ t('preview.loading') }}</p>
    <div v-else-if="!pending && !rows.length && !failed" class="intro">
      <button
        type="button"
        class="welcome-action"
        :aria-label="t('files.pick')"
        :title="t('files.pick')"
        @click="files.pick()"
      >
        <AppIcon name="preview" :size="80" class="welcome-icon" />
      </button>
      <h2>{{ t('preview.welcome') }}</h2>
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
      </header>
      <p v-if="!filtered.length" class="no-results" role="status">{{ t('preview.noResults') }}</p>
      <ul v-if="filtered.length" :class="{ tiles: grid }" :aria-busy="busy || mutating">
        <li v-for="row in filtered" :key="row.id">
          <button
            type="button"
            class="open"
            :disabled="busy || mutating"
            @click="reopen(row)"
            :title="row.canReopen ? row.name : t('files.reselectRequired')"
          >
            <FileBadge :name="row.name" />
            <span class="label">
              <bdi>{{ row.name }}</bdi>
              <small v-if="!row.canReopen">{{ t('preview.reselectHint') }}</small>
            </span>
            <span class="size">{{ fileSize(row.size) }}</span>
            <time :datetime="new Date(row.lastOpenedAt).toISOString()">{{
              formatDate(row.lastOpenedAt)
            }}</time>
          </button>
          <button
            type="button"
            class="remove"
            :disabled="busy || mutating"
            :aria-label="t('files.remove', { name: row.name })"
            :title="t('files.remove', { name: row.name })"
            @click="removeRow(row.id)"
          >
            <UiIcon name="close" :size="14" />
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
  overflow-x: hidden;
  overflow-y: auto;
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
  margin: clamp(24px, 14cqh, 120px) auto auto;
  gap: 16px;
  padding: 20px 0;
}
.welcome-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  margin: -10px;
  border-radius: 24px;
  cursor: pointer;
  transition:
    background-color var(--duration-fast),
    transform var(--duration-fast);
}
.welcome-action:hover {
  background: var(--meowv-os-hover);
}
.welcome-action:active {
  transform: scale(0.96);
}
.welcome-action:focus-visible {
  background: var(--meowv-os-focus);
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
section {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.no-results {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  margin: 0;
  text-align: center;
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
  border-radius: var(--radius-control-compact);
  color: var(--text-secondary);
}
.modes button[aria-pressed='true'] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 3px #0002;
}
.modes button:hover {
  background: var(--meowv-os-hover);
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  border-radius: 10px;
}
li:hover {
  background: var(--meowv-os-hover);
}
li .open {
  flex: 1;
  min-width: 0;
  display: grid;
  align-items: center;
  text-align: start;
  gap: 12px;
  grid-template-columns: auto minmax(0, 1fr) 5.5em 8em;
  padding: 9px;
  border-radius: 10px;
}
li .open:focus-visible {
  background: var(--meowv-os-selected);
}
.label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  max-width: 100%;
}
bdi {
  font-size: var(--text-control-size);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.label small {
  font-size: var(--text-caption-size);
  color: light-dark(#9a5b0b, #f3bd6f);
}
.size,
time {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
  text-align: end;
  white-space: nowrap;
}
.remove {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-inline-end: 6px;
  border-radius: var(--radius-control-compact);
  color: var(--text-secondary);
  opacity: 0;
}
.remove:hover {
  background: var(--meowv-os-selected);
  color: var(--meowv-os-danger);
  opacity: 1;
}
li:hover .remove,
li:focus-within .remove {
  opacity: 1;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
  gap: 8px;
}
.tiles li {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.tiles li:hover {
  background: none;
}
.tiles li .open {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 4px;
  padding: 12px 6px;
  overflow: hidden;
}
.tiles .badge {
  width: 60px;
  height: 72px;
  margin-bottom: 5px;
}
.tiles .remove {
  position: absolute;
  top: 6px;
  inset-inline-end: 6px;
  margin: 0;
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.1);
}
@container (max-width: 520px) {
  li .open {
    grid-template-columns: auto minmax(0, 1fr);
  }
  li .open time,
  li .open .size {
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
@media (hover: none), (pointer: coarse) {
  .modes button {
    width: 44px;
    height: 44px;
  }
  .remove {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
    opacity: 1;
  }
}
@media (forced-colors: active) {
  label:focus-within,
  button:focus-visible {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
}
</style>

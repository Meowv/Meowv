<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Translate } from '@/i18n';
import type { RecentFile } from '@/domain/file';
import { getSystemApp } from '@/domain/systemApps';
import { AppIcon, UiIcon } from '@/shared/icons';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import type { FileDialog } from './center';

const props = defineProps<{ state: FileDialog; t: Translate }>();
defineEmits<{
  close: [];
  remove: [id?: string];
  open: [row: RecentFile, reselect?: boolean, force?: boolean];
  pick: [];
}>();
const search = ref('');
const confirming = ref(false);
const selected = ref(props.state.kind === 'choose' ? props.state.handlers[0]?.appId : undefined);
const rows = computed(() =>
  props.state.kind === 'recent'
    ? props.state.rows.filter((row) =>
        row.name.toLowerCase().includes(search.value.trim().toLowerCase()),
      )
    : [],
);
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
</script>

<template>
  <MeowvOSModal
    :title="t(state.kind === 'conflict' ? 'files.changed' : 'files.' + state.kind)"
    :close-label="t('common.close')"
    z-index="var(--system-layer-dialog)"
    :maximizable="false"
    :max-width="state.kind === 'recent' ? 540 : 420"
    @close="$emit('close')"
  >
    <div class="file-panel flex flex-col gap-4 px-5 pt-3 pb-5 text-sm">
      <template v-if="state.kind === 'recent'">
        <template v-if="confirming">
          <p>{{ t('files.confirm') }}</p>
          <div class="flex justify-end gap-2">
            <button class="meowv-os-secondary-button" @click="confirming = false">
              {{ t('common.cancel') }}
            </button>
            <button
              class="meowv-os-danger-button"
              @click="
                confirming = false;
                $emit('remove');
              "
            >
              {{ t('files.clear') }}
            </button>
          </div>
        </template>
        <template v-else>
          <input
            v-if="state.rows.length"
            v-model="search"
            type="search"
            class="meowv-os-input"
            :aria-label="t('files.search')"
            :placeholder="t('files.search')"
          />
          <ul
            v-if="rows.length"
            v-reveal-scrollbar
            class="desktop-app-scroll min-h-0 overflow-y-auto"
          >
            <li v-for="row in rows" :key="row.id" class="flex items-center gap-1">
              <button
                class="file-row meowv-os-list-row flex min-w-0 flex-1 items-center gap-2 p-2 text-left"
                @click="$emit('open', row)"
              >
                <AppIcon
                  v-if="getSystemApp(row.appId)"
                  :name="getSystemApp(row.appId)!.icon"
                  size="32px"
                />
                <UiIcon v-else name="file-text" :size="24" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate" :title="row.name">{{ row.name }}</span>
                  <span class="block truncate text-xs text-[var(--text-muted)]"
                    >{{ dateFormat.format(row.lastOpenedAt) }} ·
                    {{ Math.ceil(row.size / 1024) }} KB</span
                  >
                </span>
                <span class="text-xs text-[var(--meowv-os-accent)]">{{
                  t(row.handle ? 'files.open' : 'files.reselect')
                }}</span>
              </button>
              <button
                class="file-row file-row-action meowv-os-list-row p-2"
                :aria-label="t('files.choose')"
                :title="t('files.choose')"
                @click="$emit('open', row, false, true)"
              >
                <UiIcon name="apps" :size="16" />
              </button>
              <button
                class="file-row file-row-action meowv-os-list-row p-2"
                :aria-label="t('files.remove', { name: row.name })"
                :title="t('files.remove', { name: row.name })"
                @click="$emit('remove', row.id)"
              >
                <UiIcon name="close" :size="16" />
              </button>
            </li>
          </ul>
          <div v-else class="flex flex-col items-center gap-3 py-6 text-[var(--text-secondary)]">
            <UiIcon name="files" :size="38" class="text-[var(--meowv-os-accent)]" />
            <p role="status">
              {{
                t(
                  state.loading
                    ? 'common.loading'
                    : state.rows.length
                      ? 'files.noMatch'
                      : 'files.empty',
                )
              }}
            </p>
          </div>
          <footer
            class="flex flex-wrap items-center gap-2 border-t border-[var(--meowv-os-divider)] pt-3"
          >
            <p class="min-w-32 flex-1 text-xs text-[var(--text-muted)]">{{ t('files.local') }}</p>
            <button
              v-if="state.rows.length && !state.appId"
              class="meowv-os-secondary-button"
              @click="confirming = true"
            >
              {{ t('files.clear') }}
            </button>
            <button class="meowv-os-primary-button" @click="$emit('pick')">
              {{ t('files.pick') }}
            </button>
          </footer>
        </template>
      </template>
      <template v-else>
        <strong class="truncate" :title="state.name">{{ state.name }}</strong>
        <template v-if="state.kind === 'choose'">
          <div class="grid gap-1">
            <label
              v-for="{ appId } in state.handlers"
              :key="appId"
              class="file-row meowv-os-list-row flex items-center gap-3 p-2"
            >
              <input v-model="selected" type="radio" name="handler" :value="appId" />
              <AppIcon v-if="getSystemApp(appId)" :name="getSystemApp(appId)!.icon" size="32px" />
              {{ t(getSystemApp(appId)?.titleKey ?? appId) }}
            </label>
          </div>
          <div class="flex flex-wrap justify-end gap-2">
            <button class="meowv-os-secondary-button" @click="state.finish(selected, true)">
              {{ t('files.default') }}
            </button>
            <button class="meowv-os-primary-button" @click="state.finish(selected)">
              {{ t('files.once') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p>{{ t('files.conflict') }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <button class="meowv-os-secondary-button" @click="$emit('close')">
              {{ t('common.cancel') }}
            </button>
            <button class="meowv-os-danger-button" @click="state.finish('overwrite')">
              {{ t('files.overwrite') }}
            </button>
            <button class="meowv-os-primary-button" @click="state.finish('saveAs')">
              {{ t('files.saveAs') }}
            </button>
          </div>
        </template>
      </template>
    </div>
  </MeowvOSModal>
</template>

<style scoped>
.file-panel {
  max-height: calc(100dvh - 7rem);
  overflow: auto;
  color: var(--text);
}
.file-row:has(:checked) {
  background: var(--meowv-os-selected);
}
.file-row:focus-visible,
.file-row:has(input:focus-visible) {
  background-color: var(--meowv-os-focus);
}
@media (pointer: coarse) {
  .file-row-action {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
</style>

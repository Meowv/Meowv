<script setup lang="ts">
import { computed, useId } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon, type UiIconName } from '@/shared/icons';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import { layoutDifferences } from './layoutDifferences';
import type { SyncConflict, SyncStrategy } from './types';

const props = defineProps<{
  t: Translate;
  conflict: SyncConflict | null;
  busy: boolean;
  reviewing?: boolean;
  reviewFailed?: boolean;
  changedInOtherTab?: boolean;
  reviewUpdated?: boolean;
}>();

const emit = defineEmits<{
  resolve: [strategy: SyncStrategy];
  later: [];
  retry: [];
}>();

const descriptionId = useId();
const differences = computed(() => props.conflict && layoutDifferences(props.conflict, props.t));

const choices: Array<{
  key: SyncStrategy;
  icon: UiIconName;
  colour: string;
  background: string;
}> = [
  {
    key: 'cloudOverwriteLocal',
    icon: 'download',
    colour: 'text-[var(--meowv-os-accent)]',
    background: 'bg-[var(--meowv-os-accent)]/20',
  },
  {
    key: 'localOverwriteCloud',
    icon: 'upload',
    colour: 'text-[var(--meowv-os-warning)]',
    background: 'bg-[var(--meowv-os-selected)]',
  },
];
</script>

<template>
  <MeowvOSModal
    data-sync-conflict
    :title="t('sync.conflictTitle')"
    :description-id="descriptionId"
    :close-label="t('sync.later')"
    :close-on-backdrop="false"
    :dirty="busy"
    :max-width="448"
    max-height="calc(100dvh - 32px)"
    :maximizable="false"
    z-index="var(--system-layer-dialog)"
    @close="emit('later')"
  >
    <div class="flex max-h-[calc(100dvh-80px)] min-h-0 flex-col md:max-h-[calc(100dvh-88px)]">
      <div class="desktop-scrollbar min-h-0 space-y-4 overflow-y-auto px-5 pt-2 pb-3 md:px-6">
        <p
          :id="descriptionId"
          class="text-center text-sm leading-relaxed text-[var(--text-secondary)]"
        >
          {{ t('sync.conflictDesc') }}
        </p>

        <p v-if="reviewing" role="status" class="text-center text-sm text-[var(--text-secondary)]">
          {{ t('sync.reviewing') }}
        </p>
        <div v-else-if="reviewFailed" class="space-y-2 text-center">
          <p role="alert" class="text-sm text-[var(--text-secondary)]">
            {{ t(changedInOtherTab ? 'sync.reviewChangedInOtherTab' : 'sync.reviewFailed') }}
          </p>
          <button class="meowv-os-secondary-button" type="button" @click="emit('retry')">
            {{ t('common.retry') }}
          </button>
        </div>
        <p
          v-else-if="reviewUpdated"
          role="status"
          class="text-center text-sm text-[var(--text-secondary)]"
        >
          {{ t('sync.reviewUpdated') }}
        </p>

        <div v-if="differences && !reviewing">
          <div class="grid grid-cols-2 gap-3">
            <div
              v-for="(side, index) in differences"
              :key="side.title"
              class="min-w-0 rounded-xl bg-[var(--meowv-os-tile)] p-3 text-center [overflow-wrap:anywhere]"
            >
              <p class="text-xs font-semibold text-[var(--text-secondary)]">{{ side.title }}</p>
              <p class="my-1 text-lg font-bold text-[var(--text)]">
                {{
                  index === 1 && conflict && !conflict.remote.exists
                    ? t('sync.emptyCloudLayout')
                    : `${side.count} ${t('sync.items')}`
                }}
              </p>
              <p v-if="side.extra" class="text-xs leading-relaxed text-[var(--text)]">
                {{ t('sync.extraItems', { items: side.extra }) }}
              </p>
            </div>
          </div>
          <p class="mt-2 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
            {{ t(reviewFailed ? 'sync.stalePreview' : 'sync.previewScope') }}
          </p>
        </div>

        <div v-if="conflict && !reviewing && !reviewFailed" class="space-y-3">
          <template v-for="choice in choices" :key="choice.key">
            <button
              v-if="conflict.remote.exists || choice.key === 'localOverwriteCloud'"
              type="button"
              :disabled="busy"
              :data-sync-strategy="choice.key"
              class="w-full rounded-xl border border-transparent bg-[var(--meowv-os-tile)] p-3 text-left transition-colors hover:bg-[var(--meowv-os-hover)] disabled:opacity-50"
              @click="emit('resolve', choice.key)"
            >
              <span class="flex items-center gap-3">
                <span
                  class="flex size-9 shrink-0 items-center justify-center rounded-full"
                  :class="[choice.background, choice.colour]"
                >
                  <UiIcon :name="choice.icon" :size="22" />
                </span>
                <span class="min-w-0">
                  <span
                    class="block text-(length:--text-control-size) font-semibold text-[var(--text)]"
                  >
                    {{
                      t(
                        conflict.remote.exists
                          ? `sync.${choice.key}`
                          : 'sync.saveLocalToEmptyCloud',
                      )
                    }}
                  </span>
                  <span class="block text-xs leading-relaxed text-[var(--text-secondary)]">
                    {{
                      t(
                        conflict.remote.exists
                          ? `sync.${choice.key}Desc`
                          : 'sync.saveLocalToEmptyCloudDesc',
                      )
                    }}
                  </span>
                </span>
              </span>
            </button>
          </template>
        </div>
      </div>
      <div class="shrink-0 space-y-2 border-t border-[var(--border)] px-5 pt-3 pb-4 text-center">
        <button
          class="meowv-os-secondary-button"
          type="button"
          :disabled="busy"
          data-sync-conflict-later
          @click="emit('later')"
        >
          {{ t('sync.later') }}
        </button>
        <p class="text-xs leading-relaxed text-[var(--text-secondary)]">
          {{ t('sync.laterDescription') }}
        </p>
      </div>
    </div>
  </MeowvOSModal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Translate } from '@/i18n'
import { showToast } from '@/shared/composables/useToast'
import { useNotesStore } from '../store'

const props = defineProps<{ id: string; t: Translate }>()
const notes = useNotesStore()
const status = computed(() => notes.statuses[props.id])
function retry() {
  void notes.save(props.id).catch(() => undefined)
}
function resolve(keep: boolean) {
  void notes.resolveConflict(props.id, keep).catch(() => {
    showToast(props.t('notes.saveFailed'), { kind: 'error' })
  })
}
</script>

<template>
  <div v-if="status === 'failed' || status === 'conflict'" class="note-feedback" role="status">
    <span>{{ t(status === 'conflict' ? 'notes.conflict' : 'notes.saveFailed') }}</span>
    <template v-if="status === 'conflict'">
      <button type="button" class="meowv-os-control-glow" @click="resolve(true)">{{ t('notes.keepDraft') }}</button>
      <button type="button" class="meowv-os-control-glow" @click="resolve(false)">{{ t('notes.useRemote') }}</button>
    </template>
    <button v-else type="button" class="meowv-os-control-glow" @click="retry">{{ t('notes.retry') }}</button>
  </div>
</template>

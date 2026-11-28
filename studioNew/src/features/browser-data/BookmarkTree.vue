<script setup lang="ts">
import type { BrowserBookmark } from '@/core/platform/browser'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import BrowserLinkRow from './BrowserLinkRow.vue'

defineProps<{
  nodes: BrowserBookmark[]
  t: (key: string, params?: Record<string, string | number>) => string
}>()
const emit = defineEmits<{ copy: [url: string]; remove: [node: BrowserBookmark] }>()
</script>

<template>
  <ul class="space-y-1">
    <li v-for="node in nodes" :key="node.id">
      <BrowserLinkRow v-if="isAllowedLinkUrl(node.url)" :title="node.title" :url="node.url" :t="t"
        @copy="emit('copy', node.url)" @remove="emit('remove', node)" />
      <details v-else-if="!node.url">
        <summary class="cursor-pointer truncate rounded-lg px-3 py-2 text-[13px] text-white/70 hover:bg-white/10">
          {{ node.title || '📁' }}
        </summary>
        <BookmarkTree v-if="node.children?.length" :nodes="node.children" :t="t"
          class="ml-3 border-l border-white/10 pl-2" @copy="emit('copy', $event)" @remove="emit('remove', $event)" />
      </details>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { BrowserBookmark } from '@/core/platform/browser'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'

defineProps<{ nodes: BrowserBookmark[] }>()
</script>

<template>
  <ul class="space-y-1">
    <li v-for="node in nodes" :key="node.id">
      <a v-if="isAllowedLinkUrl(node.url)" :href="node.url" :title="node.url" target="_blank" rel="noopener noreferrer"
        class="block truncate rounded-lg bg-white/5 px-3 py-2 text-[13px] text-white/85 hover:bg-white/10"
      >{{ node.title || node.url }}</a>
      <details v-else-if="!node.url">
        <summary class="cursor-pointer truncate rounded-lg px-3 py-2 text-[13px] text-white/70 hover:bg-white/10">
          {{ node.title || '📁' }}
        </summary>
        <BookmarkTree v-if="node.children?.length" :nodes="node.children" class="ml-3 border-l border-white/10 pl-2" />
      </details>
    </li>
  </ul>
</template>

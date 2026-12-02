<script setup lang="ts">
import { onErrorCaptured, onUnmounted } from 'vue'
import { defaultT } from '@/features/desktop/i18n/messages'
import { readableError } from '@/core/shared/errors'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'

const ROUTE_ERROR_KEY = 'route-error'
const reload = () => window.location.reload()

onErrorCaptured((error) => {
  console.error('[studio] route error', error)
  showToast(readableError(error, defaultT), {
    kind: 'error',
    key: ROUTE_ERROR_KEY,
    action: { label: defaultT('common.reload'), run: reload },
  })
  return false
})

onUnmounted(() => dismissToastKey(ROUTE_ERROR_KEY))
</script>

<template>
  <slot />
</template>

<script setup lang="ts">
import { onErrorCaptured, onUnmounted } from 'vue'
import { readableError } from '@/core/shared/errors'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'

const ROUTE_ERROR_KEY = 'route-error'
const reload = () => window.location.reload()

onErrorCaptured((error) => {
  showToast(readableError(error), {
    kind: 'error',
    key: ROUTE_ERROR_KEY,
    action: { label: '重新加载', run: reload },
  })
  return false
})

onUnmounted(() => dismissToastKey(ROUTE_ERROR_KEY))
</script>

<template>
  <slot />
</template>

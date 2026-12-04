<script setup lang="ts">
import StudioModal from './StudioModal.vue'
import { confirmRequest, resolveConfirm } from '@/shared/composables/useConfirm'

/**
 * 全局确认弹窗。复用共享 macOS 风格模态框并 Teleport 到 body，
 * 避免被窗口的 transform 与 overflow 裁剪；状态与 Promise 由 useConfirm 管理。
 */
</script>

<template>
  <Teleport to="body">
    <StudioModal
      v-if="confirmRequest"
      :title="confirmRequest.title"
      :close-label="confirmRequest.cancelLabel"
      :max-width="420"
      :z-index="650"
      :confirm-label="confirmRequest.confirmLabel"
      data-confirm-dialog
      @close="resolveConfirm(false)"
      @confirm="resolveConfirm(true)"
    >
      <div class="confirm-body">
        <p class="confirm-message" role="alert">{{ confirmRequest.message }}</p>
      </div>
    </StudioModal>
  </Teleport>
</template>

<style scoped>
.confirm-body {
  display: flex;
  min-height: 140px;
  align-items: center;
  padding: 1.25rem;
}

.confirm-message {
  color: rgb(255 255 255 / 78%);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
</style>

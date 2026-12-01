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
      data-confirm-dialog
      @close="resolveConfirm(false)"
    >
      <div class="confirm-body">
        <p class="confirm-message" role="alert">{{ confirmRequest.message }}</p>
        <div class="confirm-actions">
          <button
            type="button"
            class="studio-secondary-button"
            data-confirm-cancel
            @click="resolveConfirm(false)"
          >
            {{ confirmRequest.cancelLabel }}
          </button>
          <button
            type="button"
            :class="confirmRequest.tone === 'danger' ? 'studio-danger-button' : 'studio-primary-button'"
            data-confirm-accept
            @click="resolveConfirm(true)"
          >
            {{ confirmRequest.confirmLabel }}
          </button>
        </div>
      </div>
    </StudioModal>
  </Teleport>
</template>

<style scoped>
.confirm-body {
  display: flex;
  min-height: 140px;
  flex-direction: column;
  justify-content: space-between;
  gap: 1.5rem;
  padding: 1.25rem;
}

.confirm-message {
  color: rgb(255 255 255 / 78%);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.625rem;
}

.confirm-actions button {
  min-height: 2.25rem;
  padding: 0.4rem 0.9rem;
}
</style>

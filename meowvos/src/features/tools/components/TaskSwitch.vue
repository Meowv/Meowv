<script setup lang="ts">
import { onMounted, ref } from 'vue';
const emit = defineEmits<{ choose: [choice: 'cancel' | 'return' | 'discard'] }>();
defineProps<{ name: string }>();
const cancel = ref<HTMLButtonElement>();
onMounted(() => cancel.value?.focus());
</script>
<template>
  <div
    class="switch-task"
    role="alertdialog"
    aria-label="切换工具"
    @keydown.esc.stop.prevent="emit('choose', 'cancel')"
  >
    <strong>{{ name }}还有未保存的内容</strong>
    <p>打开另一个大型工具会释放当前任务。</p>
    <div class="bar">
      <button class="primary" @click="emit('choose', 'return')">返回原任务</button
      ><button @click="emit('choose', 'discard')">放弃并继续</button
      ><button ref="cancel" @click="emit('choose', 'cancel')">取消</button>
    </div>
  </div>
</template>
<style scoped>
.switch-task {
  margin: auto;
  padding: 22px;
  background: var(--surface);
  border-radius: var(--radius-card);
  display: grid;
  gap: 14px;
}
</style>

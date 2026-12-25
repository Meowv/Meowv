<script setup lang="ts">
import { ref } from 'vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
const status = ref('');
async function run(reverse = false) {
  status.value = '';
  try {
    const { Converter } = await import('opencc-js');
    d.result = Converter(reverse ? { from: 'tw', to: 'cn' } : { from: 'cn', to: 'tw' })(d.text);
  } catch {
    status.value = '加载失败，请重试';
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(d.result);
    status.value = '已复制';
  } catch {
    status.value = '请手动复制';
  }
}
</script>
<template>
  <div class="bar">
    <button class="primary" :disabled="!d.text" @click="run()">简转繁</button
    ><button :disabled="!d.text" @click="run(true)">繁转简</button
    ><button :disabled="!d.result" @click="copy">复制</button>{{ status }}
  </div>
  <div class="columns">
    <textarea
      v-model="d.text"
      maxlength="5000"
      placeholder="输入中文"
      @input="
        emit('dirty', !!d.text);
        d.result = d.more = '';
      "
    /><textarea readonly :value="d.result" placeholder="结果" />
  </div>
  <div v-if="d.result" style="overflow-wrap: anywhere">
    <span
      v-for="(c, i) in Array.from(d.result)"
      :key="i"
      :style="{ color: c !== d.text[i] ? 'var(--accent)' : 'inherit' }"
      >{{ c }}</span
    >
  </div>
</template>

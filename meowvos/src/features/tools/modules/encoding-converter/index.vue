<script setup lang="ts">
import { watch } from 'vue';
import { convert } from './convert';
import { useCopy } from '../../shared/useCopy';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.mode ??= 'Base64';
function run(decode: boolean) {
  try {
    d.result = convert(d.text, d.mode, decode);
    status.value = '';
  } catch {
    status.value = '输入不符合 ' + d.mode + ' 格式，请检查后重试。';
  }
}
watch(
  () => [d.text, d.result],
  () => emit('dirty', !!(d.text || d.result)),
);
const { copy, status, fallback } = useCopy();
</script>
<template>
  <div class="bar">
    <select v-model="d.mode" aria-label="编码类型">
      <option v-for="m in ['Base64', 'URL', 'Unicode', 'HTML', 'Hex']" :key="m">{{ m }}</option>
    </select>
    <button class="primary" @click="run(false)">编码</button><button @click="run(true)">解码</button
    ><button @click="[d.text, d.result] = [d.result || '', d.text]">交换</button
    ><button :disabled="!d.result" @click="copy(d.result)">复制结果</button
    ><button @click="d.text = d.result = status = ''">清空</button>
  </div>
  <div class="columns">
    <textarea v-model="d.text" placeholder="输入文本" /><textarea
      v-model="d.result"
      placeholder="转换结果"
    />
  </div>
  <small v-if="status" role="status">{{ status }}</small><input
    v-if="fallback"
    readonly
    :value="fallback"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

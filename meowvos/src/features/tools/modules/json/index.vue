<script setup lang="ts">
import JsonNode from './JsonNode.vue';
import { parse } from 'lossless-json';
import { uncomment } from '../../shared/json';
import { ref, shallowRef } from 'vue';
import { format } from '../../shared/json';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.right ??= '';
const status = ref('');
const tree = shallowRef<unknown>();
function fold() {
  if (tree.value !== undefined) {
    tree.value = undefined;
    return;
  }
  try {
    tree.value = parse(uncomment(d.text));
    status.value = '';
  } catch (e) {
    status.value = String(e);
  }
}
const old = ref<string[]>([]);
function edit(compact = false, path = '') {
  try {
    const next = format(d.text, compact, path);
    tree.value = undefined;
    old.value = [...old.value.slice(-9), d.text];
    d.text = next;
    status.value = '';
    emit('dirty', true);
  } catch (e) {
    status.value = String(e);
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(format(d.text, true));
    status.value = '已复制';
  } catch (e) {
    status.value = String(e);
  }
}
function reset() {
  tree.value = undefined;
  emit('dirty', !!d.text);
  status.value = '';
}
</script>
<template>
  <div class="bar">
    <button class="primary" @click="edit()">格式化并清理注释</button
    ><button @click="edit(true)">压缩</button><button @click="copy">压缩复制</button
    ><button
      :disabled="!old.length"
      @click="
        d.text = old.pop()!;
        reset();
      "
    >
      撤销
    </button>
    <input v-model="d.path" placeholder="路径，如 $.items.0" /><button @click="edit(false, d.path)">
      提取
    </button>
  </div>
  <button @click="fold">{{ tree === undefined ? '折叠查看' : '返回编辑' }}</button>
  <textarea
    v-if="tree === undefined"
    v-model="d.text"
    maxlength="1048576"
    placeholder="输入 JSON 或 JSONC"
    spellcheck="false"
    @input="reset"
  />
  <JsonNode v-else :value="tree" label="$" :depth="0" />
  <small role="alert">{{ status }}</small>
</template>
<style scoped>
textarea,
pre {
  font-family: monospace;
}
</style>

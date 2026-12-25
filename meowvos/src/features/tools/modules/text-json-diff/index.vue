<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { format } from '../../shared/json';
import { diff } from './diff';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.right ??= '';
const status = ref(''),
  changes = ref<ReturnType<typeof diff>>([]),
  index = ref(0),
  inline = ref(false),
  json = ref(false),
  sort = ref(true);
const result = ref<HTMLElement>();
watch(index, () =>
  nextTick(() =>
    result.value?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }),
  ),
);
function compare() {
  let side = '左侧';
  changes.value = [];
  try {
    const a = json.value ? format(d.text, false, '', sort.value) : d.text;
    side = '右侧';
    const b = json.value ? format(d.right, false, '', sort.value) : d.right;
    side = '';
    changes.value = diff(a, b);
    index.value = 0;
    status.value = changes.value.length ? '' : '内容一致';
  } catch (e) {
    status.value = side + String(e);
  }
}
function reset() {
  emit('dirty', !!(d.text || d.right));
  changes.value = [];
  status.value = '';
}
</script>
<template>
  <div class="bar">
    <label><input v-model="json" type="checkbox" @change="reset" />JSON 结构</label
    ><label v-if="json"><input v-model="sort" type="checkbox" @change="reset" />忽略键序</label
    ><button class="primary" @click="compare">对比</button
    ><button @click="inline = !inline">{{ inline ? '并排' : '行内' }}</button>
  </div>
  <div class="columns">
    <textarea v-model="d.text" placeholder="左侧原文" @input="reset" /><textarea
      v-model="d.right"
      placeholder="右侧内容"
      @input="reset"
    />
  </div>
  <div v-if="changes.length" class="bar">
    <button :disabled="!index" @click="index--">上一个</button>{{ index + 1 }} / {{ changes.length
    }}<button :disabled="index === changes.length - 1" @click="index++">下一个</button> 第
    {{ changes[index].line }} 行
  </div>
  <div v-if="changes.length" ref="result" class="changes" :class="{ inline }">
    <div v-for="(item, i) in changes" :key="i" :aria-current="index === i" @click="index = i">
      <pre v-if="item.old !== undefined" class="removed">− {{ item.line }}　{{ item.old }}</pre>
      <pre v-else class="added">+ {{ item.line }}　{{ item.next }}</pre>
    </div>
  </div>
  <small role="alert">{{ status }}</small>
</template>
<style scoped>
textarea,
pre {
  font-family: monospace;
}
.changes {
  overflow: auto;
  min-height: 86px;
  flex: 1;
}
.changes pre {
  padding: 5px;
  min-height: 0;
}
.changes > div {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.changes.inline > div {
  display: block;
}
.added {
  grid-column: 2;
  background: #199b7026;
}
.removed {
  background: #d6594526;
}
.changes [aria-current='true'] {
  box-shadow: inset 3px 0 var(--accent);
}
</style>

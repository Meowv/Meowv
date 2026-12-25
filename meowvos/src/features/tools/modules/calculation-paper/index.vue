<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { numbers } from './numbers';
import { useCopy } from '../../shared/useCopy';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
const skip = ref(true),
  excluded = ref<string[]>([]);
const lines = computed(() => numbers(d.text, skip.value));
watch(lines, () => (excluded.value = []));
const total = computed(() =>
  Number(
    lines.value
      .reduce(
        (sum, line, i) =>
          line.reduce((n, x, j) => (excluded.value.includes(i + '-' + j) ? n : n + x), sum),
        0,
      )
      .toPrecision(14),
  ),
);
watch(
  () => [d.text, d.result],
  () => emit('dirty', !!(d.text || d.result)),
);
const { copy, status, fallback } = useCopy();
</script>
<template>
  <div class="bar">
    <label><input v-model="skip" type="checkbox" />排除日期和编号</label
    ><strong>总计 {{ total }}</strong
    ><button @click="copy(String(total))">复制</button>
  </div>
  <div class="columns">
    <textarea v-model="d.text" placeholder="每行输入一笔，例如 午餐 35.50" />
    <div style="overflow: auto">
      <small>点击数字排除或恢复</small>
      <div v-for="(line, i) in lines" :key="i" class="bar">
        {{ i + 1
        }}<button
          v-for="(n, j) in line"
          :key="j"
          :style="{ textDecoration: excluded.includes(i + '-' + j) ? 'line-through' : '' }"
          @click="
            excluded = excluded.includes(i + '-' + j)
              ? excluded.filter((x) => x !== i + '-' + j)
              : [...excluded, i + '-' + j]
          "
        >
          {{ n }}
        </button>
      </div>
    </div>
  </div>
  <small v-if="status" role="status">{{ status }}</small><input
    v-if="fallback"
    readonly
    :value="fallback"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

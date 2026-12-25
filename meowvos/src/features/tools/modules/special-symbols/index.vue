<script setup lang="ts">
import { computed } from 'vue';
import { useCopy } from '../../shared/useCopy';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();

const d = props.draft;
d.text ??= '';
d.group ??= '全部';
const groups: Record<string, string[]> = {
  数学: [...'±×÷≈≠≤≥∞π√∑∫∏∂∇∈∩∪∅⊂⊆∴∵°‰℃²³'],
  箭头: [...'←↑→↓↔↕↖↗↘↙⇐⇒⇔➜➤'],
  标点: [...'「」『』【】《》〈〉•…—·§¶※№™®©￥€£¥₿'],
  图形: [...'★☆●○■□◆◇▲△▼▽✓✗♡♥♣♠♦☀☁☂☃♫♪'],
  组合: ['❤️', '👩‍💻', '🏳️‍🌈', '1️⃣', '👍🏻', '👨‍👩‍👧', 'é'],
};
const symbols = computed(() =>
  Object.entries(groups).flatMap(([name, items]) =>
    d.group === '全部' || name === d.group ? items.filter((s) => (name + s).includes(d.text)) : [],
  ),
);
const { copy, status, fallback } = useCopy();
</script>
<template>
  <div class="bar">
    <select v-model="d.group" aria-label="分类">
      <option>全部</option>
      <option v-for="(_, g) in groups" :key="g">{{ g }}</option></select
    ><input v-model="d.text" placeholder="搜索分类或符号" />
  </div>
  <div class="bar">
    <button v-for="s in symbols" :key="s" style="font-size: 21px; min-width: 44px" @click="copy(s)">
      {{ s }}
    </button>
  </div>
  <small v-if="status" role="status">{{ status }}</small><input
    v-if="fallback"
    readonly
    :value="fallback"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

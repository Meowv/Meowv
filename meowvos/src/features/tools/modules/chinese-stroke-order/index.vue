<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string>; active: boolean }>();
const d = props.draft;
d.text ??= '汉字';
const characters = computed(() => [...new Set(d.text.match(/\p{Script=Han}/gu))]);
const char = ref(characters.value[0]),
  paths = ref<string[]>([]),
  step = ref(0),
  speed = ref(600),
  play = ref(false),
  status = ref('');
watch(characters, (list) => (char.value = list[0]));
watch(
  char,
  async (c, _, cleanup) => {
    play.value = false;
    step.value = 0;
    paths.value = [];
    status.value = '';
    if (!c) return;
    const task = new AbortController();
    cleanup(() => task.abort());
    try {
      const base = import.meta.env.DEV ? '/node_modules/hanzi-writer-data/' : '/assets/strokes/';
      const data = await (
        await fetch(base + encodeURIComponent(c) + '.json', { signal: task.signal })
      ).json();
      if (!task.signal.aborted) {
        paths.value = data.strokes;
        play.value = true;
      }
    } catch {
      if (!task.signal.aborted) status.value = '暂无此字笔顺，请选择其他汉字';
    }
  },
  { immediate: true },
);
let timer: number | undefined;
watch([play, speed, () => props.active], () => {
  clearInterval(timer);
  if (props.active && play.value)
    timer = window.setInterval(() => {
      if (step.value < paths.value.length) step.value++;
      else play.value = false;
    }, speed.value);
});
onBeforeUnmount(() => clearInterval(timer));
</script>
<template>
  <div class="bar">
    <input v-model="d.text" maxlength="32" placeholder="输入汉字" /><button
      v-for="c in characters"
      :key="c"
      :aria-pressed="c === char"
      @click="char = c"
    >
      {{ c }}</button
    >{{ status }}
  </div>
  <svg viewBox="0 0 1024 1024" style="min-height: 120px; flex: 1; width: 100%">
    <path
      stroke="currentColor"
      stroke-dasharray="14 10"
      opacity=".3"
      fill="none"
      d="M0 0H1024V1024H0Z M0 0L1024 1024M1024 0L0 1024M512 0V1024M0 512H1024"
    />
    <g transform="translate(0 900) scale(1 -1)">
      <path
        v-for="(path, i) in paths"
        :key="i"
        :d="path"
        :fill="i === step - 1 ? 'var(--accent)' : 'currentColor'"
        :opacity="i < step ? 1 : 0.1"
      />
    </g>
  </svg>
  <div class="bar">
    <button
      :disabled="!step"
      @click="
        play = false;
        step--;
      "
    >
      上一步</button
    ><button @click="play = !play">{{ play ? '暂停' : '播放' }}</button
    ><button
      :disabled="step >= paths.length"
      @click="
        play = false;
        step++;
      "
    >
      下一步</button
    ><button
      @click="
        step = 0;
        play = true;
      "
    >
      重播</button
    >{{ step }} / {{ paths.length
    }}<select v-model.number="speed">
      <option :value="1200">0.5×</option>
      <option :value="600">1×</option>
      <option :value="300">2×</option>
    </select>
  </div>
</template>

<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ active: boolean }>();
const pool = [...'🍇🍉🍊🥑🍑🍒🍍🥝🍓🥥🍐🍋🍏🍎🥭🍅🌽🫐🥕🍆🍄🌶🥦🥔🍌'];
const tiles = ref<string[]>([]),
  first = ref(-1),
  seconds = ref(60),
  score = ref(0);
function round() {
  const items = [...pool];
  const result = Array.from(
    { length: 19 },
    () => items.splice(Math.floor(Math.random() * items.length), 1)[0],
  );
  result.splice(Math.floor(Math.random() * 20), 0, result[Math.floor(Math.random() * 19)]);
  tiles.value = result;
  first.value = -1;
}
function choose(i: number) {
  if (first.value < 0) {
    first.value = i;
    return;
  }
  if (first.value !== i && tiles.value[first.value] === tiles.value[i]) {
    score.value++;
    round();
  } else first.value = -1;
}
round();
let timer: number | undefined;
watch(
  () => props.active,
  () => {
    first.value = -1;
  },
);
timer = window.setInterval(() => {
  if (props.active && !document.hidden && seconds.value) seconds.value--;
}, 1000);
onBeforeUnmount(() => clearInterval(timer));
</script>
<template>
  <div class="bar">
    找出唯一一对相同表情 · {{ seconds }} 秒 · {{ score }} 分<button
      @click="
        score = 0;
        seconds = 60;
        round();
      "
    >
      重开
    </button>
  </div>
  <div class="board">
    <button
      v-for="(tile, i) in tiles"
      :key="i"
      :disabled="!seconds"
      :aria-pressed="first === i"
      @click="choose(i)"
    >
      {{ tile }}
    </button>
  </div>
</template>
<style scoped>
.board {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
  width: min(100%, 440px);
  margin: auto;
}
.board button {
  font-size: clamp(20px, 5cqw, 34px);
  aspect-ratio: 1.3;
}
</style>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

const props = defineProps<{ draft: Record<string, string> }>();

const d = props.draft;
const answers = [
  '先睡一觉，明早再决定。',
  '值得一试。',
  '把问题写下来。',
  '相信第一反应。',
  '给对方一点时间。',
  '先完成最小的一步。',
  '问问真正了解你的人。',
  '再等等。',
  '答案就在你刚才的犹豫里。',
  '是的。',
  '换个角度想想。',
  '放下它，继续往前走。',
];
function ask() {
  const pool = answers.filter((x) => x !== d.answer);
  d.answer = pool[Math.floor(Math.random() * pool.length)];
}
</script>
<template>
  <div class="book">
    <strong :key="d.answer">{{ d.answer || '在心里想一个问题' }}</strong><button
      class="primary"
      @click="ask"
    >
      {{ d.answer ? '再问一次' : '翻开答案' }}
    </button>
  </div>
</template>
<style scoped>
.book {
  margin: auto;
  text-align: center;
  width: 100%;
  padding-block: 20px;
}
strong {
  display: block;
  margin: 16px auto;
  font-size: 1.2em;
}
@media (prefers-reduced-motion: no-preference) {
  .book strong {
    animation: turn 0.35s;
  }
}
@keyframes turn {
  from {
    opacity: 0;
    transform: rotateX(70deg);
  }
}
</style>

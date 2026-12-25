<script setup lang="ts">
import { ref, watch } from 'vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ active: boolean }>();

const keys = ref<string[]>([]);
watch(
  () => props.active,
  () => (keys.value = []),
);
function press(e: KeyboardEvent) {
  if (props.active && !keys.value.includes(e.code)) keys.value.push(e.code);
}
</script>
<template>
  <div
    class="keyboard"
    tabindex="0"
    @keydown="press"
    @keyup="keys = keys.filter((k) => k !== $event.code)"
    @blur="keys = []"
  >
    <strong>{{ keys.join(' + ') || '点此区域，按下任意组合键' }}</strong>
    <div v-for="row in ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']" :key="row">
      <kbd
        v-for="k in row"
        :key="k"
        :class="{ lit: keys.includes((Number.isNaN(+k) ? 'Key' : 'Digit') + k) }"
        >{{ k }}</kbd
      >
    </div>
  </div>
</template>
<style scoped>
.keyboard {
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
kbd {
  display: inline-block;
  width: 8%;
  max-width: 44px;
  line-height: 36px;
  background: var(--field);
  margin: 2px;
  border-radius: 6px;
}
.lit {
  background: var(--accent);
  color: white;
}
</style>

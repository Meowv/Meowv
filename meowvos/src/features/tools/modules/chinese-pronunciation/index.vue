<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
const status = ref('');
async function run() {
  status.value = '';
  try {
    const { pinyin } = await import('pinyin-pro');
    d.result = pinyin(d.text);
    d.more = Array.from(d.text)
      .map((c) => c + ' ' + pinyin(c, { multiple: true }))
      .join('　');
  } catch {
    status.value = '加载失败，请重试';
  }
}
let voice: SpeechSynthesisUtterance | undefined;
function speak(text: string) {
  const synth = window.speechSynthesis;
  const local = synth?.getVoices().find((v) => v.localService && /^zh[-_]CN/i.test(v.lang));
  if (!local) {
    status.value = '系统没有可用的本地普通话语音，仍可查看拼音。';
    return;
  }
  if (voice) synth.cancel();
  voice = new SpeechSynthesisUtterance(text);
  voice.voice = local;
  voice.lang = local.lang;
  voice.onend = () => {
    voice = undefined;
  };
  synth.speak(voice);
}
onBeforeUnmount(() => {
  if (voice) window.speechSynthesis.cancel();
});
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
    <button class="primary" :disabled="!d.text" @click="run()">标注拼音</button
    ><button :disabled="!d.text" @click="speak(d.text)">本地合成朗读</button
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
  <div v-if="d.more" class="bar">
    <button v-for="(c, i) in d.more.split('　')" :key="i" @click="speak(Array.from(c)[0])">
      {{ c }}
    </button>
  </div>
</template>

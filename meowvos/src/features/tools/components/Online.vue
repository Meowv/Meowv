<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import { ref, computed, onBeforeUnmount, watch } from 'vue';
const props = defineProps<{ id: string; draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
const translate = props.id === 'translation';
const key = ref(''),
  busy = ref(false),
  status = ref('');
let controller: AbortController | undefined;
const endpoint = computed(() => {
  try {
    const url = new URL(d.url);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash)
      return url.href;
  } catch {
    return '';
  }
  return '';
});
watch(
  () => d.url,
  () => {
    key.value = '';
  },
);
async function send() {
  if (!endpoint.value || busy.value) return;
  busy.value = true;
  status.value = '';
  const task = (controller = new AbortController());
  const timer = setTimeout(() => task.abort(), 60000);
  const messages = [
    {
      role: 'system',
      content: translate
        ? '只输出译文，' + (d.reverse ? '将英文翻译成中文。' : '将中文翻译成英文。')
        : '将用户需求改写成清晰可执行的提示词。保留目标和限制，不编造事实，只返回改写结果。',
    },
    { role: 'user', content: d.text },
  ];
  if (!translate && d.result && d.follow)
    messages.push({ role: 'assistant', content: d.result }, { role: 'user', content: d.follow });
  try {
    const response = await fetch(endpoint.value, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: task.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(key.value ? { Authorization: 'Bearer ' + key.value } : {}),
      },
      body: JSON.stringify({ model: d.model, messages }),
    });
    if (!response.ok) throw Error(String(response.status));
    const result = (await response.json()).choices?.[0]?.message?.content;
    if (typeof result !== 'string' || !result) throw Error();
    if (!task.signal.aborted) {
      d.result = result;
      d.follow = '';
    }
  } catch (e) {
    status.value = task.signal.aborted
      ? '已取消或超时，草稿已保留。'
      : '请求失败，请检查地址、跨域、模型和密钥。' +
        (e instanceof Error && /^\d+$/.test(e.message) ? e.message : '');
  } finally {
    clearTimeout(timer);
    busy.value = false;
  }
}
onBeforeUnmount(() => {
  controller?.abort();
  key.value = '';
});
async function copy() {
  try {
    await navigator.clipboard.writeText(d.result);
    status.value = '已复制';
  } catch {
    status.value = '请手动复制结果';
  }
}
</script>
<template>
  <fieldset :disabled="busy" class="bar" @input="emit('dirty', true)">
    <input
      v-model="d.url"
      style="flex: 1 1 260px"
      placeholder="完整 HTTPS 地址，如 https://example.com/v1/chat/completions"
      autocomplete="off"
    />
    <input v-model="d.model" placeholder="模型名" /><input
      v-model="key"
      type="password"
      autocomplete="new-password"
      placeholder="API Key（仅本次）"
    />
  </fieldset>
  <small
    >手动提交会向 {{ endpoint || '你填写的 HTTPS 接口' }} 发送密钥、模型、任务指令及原文{{
      translate ? '' : '，继续调整时附上当前结果和调整要求'
    }}。可能产生费用，请确认服务可信。</small
  >
  <div class="bar">
    <button
      v-if="translate"
      :disabled="busy"
      @click="
        d.reverse = d.reverse ? '' : '1';
        [d.text, d.result] = [d.result, d.text];
      "
    >
      {{ d.reverse ? '英文 → 中文' : '中文 → 英文' }} ⇄
    </button>
    <button class="primary" :disabled="busy || !endpoint || !d.model || !d.text" @click="send">
      {{ translate ? '翻译' : d.follow ? '继续调整' : '增强提示词' }}
    </button>
    <button v-if="busy" @click="controller?.abort()">取消</button>
    <button :disabled="!d.result" @click="copy">复制</button
    ><button
      :disabled="busy"
      @click="
        d.text = d.result = d.follow = status = '';
        emit('dirty', false);
      "
    >
      新建会话
    </button>
  </div>
  <div class="columns">
    <textarea
      v-model="d.text"
      :disabled="busy"
      placeholder="输入原文"
      @input="emit('dirty', true)"
    /><textarea v-model="d.result" readonly placeholder="结果" />
  </div>
  <input
    v-if="!translate && d.result"
    v-model="d.follow"
    :disabled="busy"
    placeholder="输入调整要求"
  />
  <small role="status">{{ status }}</small>
</template>

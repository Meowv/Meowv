<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { ChatParticipant } from '@/core/api/types';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { ChatSession } from './session';
import { mentionQuery, rebaseMentions } from './chat-mentions';
import {
  markdownEnter,
  markdownCodeAt,
  editMarkdown,
  type MarkdownSelection,
} from './chat-markdown-input';

const { room } = defineProps<{ room: ChatSession; avatars: Map<string, string> }>();
const field = ref<HTMLTextAreaElement>();
const caret = ref(-1),
  choice = ref(0),
  composing = ref(false);
const query = computed(() =>
  composing.value || markdownCodeAt(room.draft.content, caret.value)
    ? null
    : mentionQuery(room.draft.content, caret.value, room.draft.mentions),
);
const options = computed(() => {
  const q = query.value;
  if (!q) return [];
  return room.people
    .filter((p) => p.id !== room.userId && p.nickname.toLowerCase().includes(q.query.toLowerCase()))
    .slice(0, 6);
});
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });
const count = computed(() => {
  let total = 0;
  for (const segment of segmenter.segment(room.draft.content)) {
    if (segment.segment) total++;
  }
  return total;
});
const max = computed(() => room.status?.maxMessageChars ?? 500);
const bytes = computed(() => room.status?.maxMessageBytes ?? 2048);
const invalid = computed(
  () =>
    count.value > max.value ||
    new TextEncoder().encode(room.draft.content).length > bytes.value ||
    room.draft.mentions.length > 10,
);
function focus() {
  field.value?.focus();
}
function selection() {
  const input = field.value!;
  return { ...room.draft, start: input.selectionStart, end: input.selectionEnd };
}
function sync() {
  caret.value = field.value!.selectionStart;
  choice.value = 0;
}
function input() {
  const content = field.value!.value;
  room.draft = {
    content,
    mentions: rebaseMentions(room.draft.content, content, room.draft.mentions),
  };
  room.failure = '';
  sync();
}
async function change(value: MarkdownSelection) {
  room.draft = { content: value.content, mentions: value.mentions };
  room.failure = '';
  caret.value = -1;
  await nextTick();
  focus();
  field.value?.setSelectionRange(value.start, value.end);
}
function mention(person: ChatParticipant) {
  const current = selection(),
    from = query.value?.start ?? current.start;
  const token = '@' + person.nickname;
  const prefix = from && !/\s/.test(current.content[from - 1]!) ? ' ' : '';
  const text = prefix + token + ' ';
  const value = editMarkdown(current, [{ from, to: current.end, text }], from + text.length);
  value.mentions.push({
    userId: person.id,
    nickname: person.nickname,
    start: from + prefix.length,
    length: token.length,
  });
  void change(value);
}
function submit() {
  if (!invalid.value && !composing.value && !room.sending) {
    caret.value = -1;
    void room.send();
    focus();
  }
}
function keys(e: KeyboardEvent) {
  if (e.isComposing || composing.value || e.keyCode === 229) return;
  if (options.value.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
    e.stopPropagation();
    e.preventDefault();
    if (e.key === 'Escape') caret.value = -1;
    else if (e.key === 'Enter' || e.key === 'Tab')
      mention(options.value[choice.value] ?? options.value[0]);
    else {
      choice.value =
        (choice.value + (e.key === 'ArrowDown' ? 1 : -1) + options.value.length) %
        options.value.length;
      void nextTick(() =>
        field.value?.parentElement
          ?.querySelector('.choices [aria-selected="true"]')
          ?.scrollIntoView({ block: 'nearest' }),
      );
    }
    return;
  }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const edit = !e.ctrlKey && !e.metaKey && markdownEnter(selection(), e.shiftKey);
  if (edit) void change(edit);
  else submit();
}
defineExpose({ focus, mention });
</script>
<template>
  <footer>
    <div v-if="room.reply" class="reply">
      <span class="truncate"
        >{{ t('chat.reply') }} {{ room.reply.nickname }} · {{ room.reply.content }}</span
      ><button :aria-label="t('chat.cancelReply')" @click="room.reply = null">
        <UiIcon name="close" :size="14" />
      </button>
    </div>
    <div v-if="options.length" class="choices">
      <button
        v-for="(person, i) in options"
        :key="person.id"
        :aria-selected="i === choice"
        @mousedown.prevent
        @click="mention(person)"
      >
        <img
          v-if="avatars.has(person.id)"
          :src="avatars.get(person.id)"
          class="size-6 rounded-full object-cover"
          alt=""
        />
        <span class="truncate">{{ person.nickname }}</span>
        <small>#{{ person.id.slice(-6) }}</small>
      </button>
    </div>
    <textarea
      ref="field"
      rows="2"
      :value="room.draft.content"
      :placeholder="t('chat.draft')"
      :aria-label="t('chat.draft')"
      @input="input"
      @click="sync"
      @keyup.left="sync"
      @keyup.right="sync"
      @keydown="keys"
      @compositionstart="composing = true"
      @compositionend="
        composing = false;
        input();
      "
    />
    <div class="actions">
      <small v-if="invalid || room.failure" role="alert">{{
        invalid ? t('chat.limit', { chars: max, bytes }) : room.failure
      }}</small>
      <small v-else class="hint">{{ t('chat.hint') }}</small>
      <small class="count">{{ count }} / {{ max }}</small>
      <button
        class="meowv-os-primary-button"
        :disabled="
          invalid || room.phase !== 'connected' || room.sending || !room.draft.content.trim()
        "
        @click="submit"
      >
        {{ t(room.sending ? 'chat.sending' : room.failure ? 'chat.resend' : 'chat.send') }}
      </button>
    </div>
  </footer>
</template>
<style scoped>
footer {
  position: relative;
  flex: none;
  margin: 0 14px 14px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--meowv-os-divider);
  background: var(--meowv-os-input-bg);
}
footer:focus-within {
  background: color-mix(in srgb, var(--meowv-os-accent) 10%, var(--meowv-os-input-bg));
}
textarea {
  resize: none;
  display: block;
  width: 100%;
  outline: none;
  font-size: 14px;
  line-height: 1.6;
  background: transparent;
}
small {
  color: var(--text-muted);
  font-size: 11px;
}
[role='alert'] {
  color: light-dark(#b42318, #ffafa1);
}
.reply,
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.reply {
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 7px;
  color: var(--text-muted);
}
.actions {
  margin-top: 6px;
}
.count {
  margin-left: auto;
  white-space: nowrap;
}
.actions button {
  padding: 5px 16px;
  font-size: 13px;
  border-radius: 8px;
  flex: none;
}
.actions button:disabled {
  opacity: 0.5;
}
.choices {
  position: absolute;
  bottom: 100%;
  left: 0;
  min-width: 200px;
  max-width: 100%;
  max-height: min(150px, 30vh);
  overflow: auto;
  padding: 6px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: 0 6px 20px #0002;
}
.choices button {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 10px;
  overflow-wrap: anywhere;
  padding: 7px;
  border-radius: 6px;
}
.choices small {
  margin-left: auto;
}
.choices button:hover,
.choices [aria-selected='true'] {
  background: var(--meowv-os-selected);
}
@container (max-width:480px) {
  .hint {
    display: none;
  }
  footer {
    margin: 0 8px 8px;
  }
}
</style>

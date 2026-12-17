<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue';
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

const { room, choiceTarget } = defineProps<{
  room: ChatSession;
  avatars: Map<string, string>;
  choiceTarget?: HTMLElement;
}>();
const emit = defineEmits<{ 'mention-open': [open: boolean] }>();
const field = ref<HTMLTextAreaElement>();
const choiceList = ref<HTMLElement>();
const choiceListId = useId();
const optionId = (index: number) => choiceListId + '-' + index;
const caret = ref(-1),
  choice = ref(0),
  composing = ref(false);
const query = computed(() =>
  composing.value || caret.value < 0 || markdownCodeAt(room.draft.content, caret.value)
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
const choicesOpen = computed(() => !!choiceTarget && options.value.length > 0);
const activeChoice = computed(() => Math.min(choice.value, options.value.length - 1));
watch(choicesOpen, (open) => emit('mention-open', open), { immediate: true });
watch(
  [choiceList, activeChoice, options],
  ([list, index]) => {
    const option = list?.children.item(index);
    if (!list || !option) return;
    const bounds = list.getBoundingClientRect();
    const item = option.getBoundingClientRect();
    // 只滚候选列表，不移动窗口或消息时间线。
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  },
  { flush: 'post' },
);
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
function closeChoices() {
  caret.value = -1;
  choice.value = 0;
}
function cancelReply() {
  room.reply = null;
  void nextTick(focus);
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
  if (choicesOpen.value && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
    if (e.key === 'Tab' && e.shiftKey) {
      closeChoices();
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (e.key === 'Escape') closeChoices();
    else if (e.key === 'Enter' || e.key === 'Tab') mention(options.value[activeChoice.value]!);
    else {
      choice.value =
        (activeChoice.value + (e.key === 'ArrowDown' ? 1 : -1) + options.value.length) %
        options.value.length;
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
      ><button
        class="meowv-os-control-glow"
        type="button"
        :aria-label="t('chat.cancelReply')"
        @click="cancelReply"
      >
        <UiIcon name="close" :size="14" />
      </button>
    </div>
    <Teleport v-if="choiceTarget && choicesOpen" :to="choiceTarget">
      <div
        :id="choiceListId"
        ref="choiceList"
        class="choices"
        role="listbox"
        :aria-label="t('chat.mentionChoices')"
      >
        <button
          v-for="(person, i) in options"
          :id="optionId(i)"
          :key="person.id"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="i === activeChoice"
          @pointerdown.prevent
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
    </Teleport>
    <textarea
      ref="field"
      rows="2"
      :value="room.draft.content"
      :placeholder="t('chat.draft')"
      :aria-label="t('chat.draft')"
      aria-autocomplete="list"
      :aria-controls="choicesOpen ? choiceListId : undefined"
      :aria-activedescendant="choicesOpen ? optionId(activeChoice) : undefined"
      @input="input"
      @blur="closeChoices"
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
.reply button {
  display: grid;
  flex: none;
  place-items: center;
  min-width: var(--control-size-compact);
  min-height: var(--control-size-compact);
  border-radius: var(--radius-control-compact);
}
@media (pointer: coarse) {
  .reply button {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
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
  bottom: 4px;
  left: 14px;
  z-index: 1;
  width: 200px;
  max-width: calc(100% - 28px);
  max-height: min(150px, calc(100% - 8px));
  overflow: auto;
  overscroll-behavior: contain;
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
.choices button:hover:not([aria-selected='true']) {
  background: var(--meowv-os-hover);
}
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
  .choices {
    left: 8px;
    max-width: calc(100% - 16px);
  }
}
</style>

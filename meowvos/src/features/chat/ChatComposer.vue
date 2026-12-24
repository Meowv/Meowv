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
const helpId = useId();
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
const sendLabel = computed(() =>
  t(room.sending ? 'chat.sending' : room.failure ? 'chat.resend' : 'chat.send'),
);
const help = computed(() => {
  if (invalid.value) return t('chat.limit', { chars: max.value, bytes: bytes.value });
  if (room.failure) return room.failure;
  return !choicesOpen.value &&
    !composing.value &&
    caret.value >= 0 &&
    markdownEnter({ ...room.draft, start: caret.value, end: caret.value }, false)
    ? t('chat.markdownHint')
    : '';
});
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
  caret.value = value.start;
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
        ><b>{{ t('chat.reply') }} {{ room.reply.nickname }}</b> · {{ room.reply.content }}</span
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
    <div class="entry">
      <textarea
        ref="field"
        rows="1"
        :value="room.draft.content"
        :placeholder="t('chat.draft')"
        :aria-label="t('chat.draft')"
        :aria-describedby="help ? helpId : undefined"
        :aria-invalid="invalid || undefined"
        aria-autocomplete="list"
        :aria-controls="choicesOpen ? choiceListId : undefined"
        :aria-activedescendant="choicesOpen ? optionId(activeChoice) : undefined"
        @focus="sync"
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
      <small v-if="count >= max * 0.8 && !invalid" class="count"> {{ count }} / {{ max }} </small>
      <button
        class="send"
        :aria-label="sendLabel"
        :title="sendLabel"
        :disabled="
          invalid || room.phase !== 'connected' || room.sending || !room.draft.content.trim()
        "
        @click="submit"
      >
        <UiIcon
          :name="room.sending || room.failure ? 'refresh' : 'arrow-up'"
          :size="20"
          :class="{ sending: room.sending }"
        />
      </button>
    </div>
    <small
      v-if="help"
      :id="helpId"
      class="help"
      :role="invalid || room.failure ? 'alert' : undefined"
    >
      {{ help }}
    </small>
  </footer>
</template>
<style scoped>
footer {
  position: relative;
  flex: none;
  align-self: center;
  width: min(calc(100% - var(--chat-gutter) * 2), var(--chat-track));
  margin-bottom: var(--chat-gutter);
  padding: 6px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 24px;
  background: color-mix(in srgb, light-dark(white, #2b303b) 85%, transparent);
  backdrop-filter: blur(16px);
  box-shadow: 0 3px 14px rgb(0 0 0 / 5%);
}
footer:focus-within {
  box-shadow: inset 0 0 0 1px var(--meowv-os-accent);
}
.entry {
  display: flex;
  align-items: end;
  gap: var(--space-2);
}
textarea {
  flex: 1;
  min-width: 0;
  min-height: var(--control-size-compact);
  max-height: 120px;
  align-self: center;
  field-sizing: content;
  resize: none;
  padding: 5px 12px;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: var(--text-body-size);
  line-height: 22px;
  overscroll-behavior: contain;
}
@supports not (field-sizing: content) {
  textarea {
    min-height: 44px;
  }
}
textarea::placeholder {
  color: var(--text-muted);
}
small {
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  line-height: 18px;
}
[role='alert'] {
  color: var(--meowv-os-danger);
}
.reply {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 2px 4px 2px 10px;
  margin: 6px 8px;
  border-inline-start: 2px solid var(--meowv-os-accent);
  background: var(--meowv-os-hover);
  border-radius: var(--space-1);
  font-size: var(--text-caption-size);
  color: var(--text-muted);
}
.reply b {
  color: var(--text);
  font-weight: 600;
}
.reply button {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--chat-target);
  height: var(--chat-target);
  border-radius: var(--radius-control-compact);
}
.count {
  flex: none;
  align-self: center;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;

  color: var(--meowv-os-warning);
}
.send {
  display: grid;
  place-items: center;
  width: max(34px, var(--chat-target));
  aspect-ratio: 1;
  border-radius: 50%;
  flex: none;
  color: var(--meowv-os-accent-ink);
  background: var(--meowv-os-accent);
}
.send:disabled {
  color: var(--text-muted);
  background: var(--meowv-os-hover);
}
.send:hover:enabled {
  filter: brightness(1.1);
}
@media (prefers-reduced-motion: no-preference) {
  .sending {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
}
.help {
  display: block;
  padding: var(--space-1) var(--space-2) 0;
  overflow-wrap: anywhere;
}
.choices {
  position: absolute;
  inset-inline-start: max(var(--chat-gutter), (100% - var(--chat-track)) / 2);
  bottom: var(--space-1);
  z-index: 1;
  width: min(240px, calc(100% - var(--chat-gutter) * 2));
  max-height: min(150px, calc(100% - var(--space-2)));
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--space-1);
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--tile-shadow);
}
.choices button {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: var(--chat-target);
  gap: var(--space-2);
  overflow-wrap: anywhere;
  padding: 0 var(--space-2);
  border-radius: var(--radius-control-compact);
}
.choices small {
  margin-inline-start: auto;
}
.choices button:hover:not([aria-selected='true']) {
  background: var(--meowv-os-hover);
}
.choices [aria-selected='true'] {
  background: var(--meowv-os-selected);
  box-shadow: inset 2px 0 var(--meowv-os-accent);
}
@media (forced-colors: active) {
  footer:focus-within::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    forced-color-adjust: none;
    box-shadow: inset 0 0 0 2px Highlight;
  }
  .choices [aria-selected='true'] {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
  .choices [aria-selected='true'] small {
    color: inherit;
  }
}
</style>

<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch,
  watchEffect,
} from 'vue';
import { useAuthStore } from '@/features/account';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { defaultT as t } from '@/i18n';
import { AppIcon, UiIcon } from '@/shared/icons';
import { useChatHost } from './host';
import { createChat } from './session';
import { parseChatMarkdown } from './chat-markdown';
import { useChatAvatars } from './avatars';
import { quote } from './timeline';
import ChatComposer from './ChatComposer.vue';
import type { ChatMessage, ChatParticipant } from '@/core/api/types';
const props = defineProps<{ visible: boolean; isForeground?: () => boolean; login: () => void }>();
const auth = useAuthStore();
const host = useChatHost();
const boot = inject(BOOT_RESULT_KEY);
const chat = computed(() => host.session);
const list = ref<HTMLElement>();
const timeline = ref<HTMLElement>();
const mentionOpen = ref(false);
const composer = ref<InstanceType<typeof ChatComposer>>();
const root = ref<HTMLElement>();
const memberToggle = ref<HTMLButtonElement>();
const memberClose = ref<HTMLButtonElement>();
const membersId = useId();
const membersTitleId = useId();
const members = ref(false);
const narrow = ref(false);
const memberDrawer = computed(() => members.value && narrow.value);
let memberResize: ResizeObserver | undefined;
let memberKeyTarget: HTMLElement | undefined;
const highlighted = ref('');
let highlightTimer: number | undefined;
const shown = ref(!document.hidden && document.hasFocus());
const updateVisibility = () => {
  shown.value = !document.hidden && document.hasFocus();
};
document.addEventListener('visibilitychange', updateVisibility);
window.addEventListener('focus', updateVisibility);
window.addEventListener('blur', updateVisibility);
onBeforeUnmount(() => {
  memberResize?.disconnect();
  memberKeyTarget?.removeEventListener('keydown', dismissMembersOnEscape);
  clearTimeout(highlightTimer);
  document.removeEventListener('visibilitychange', updateVisibility);
  window.removeEventListener('focus', updateVisibility);
  window.removeEventListener('blur', updateVisibility);
  if (chat.value) chat.value.reading = false;
});
watch(
  () => auth.isVerified && (!boot || boot.scopeReady.value) && auth.userId,
  (id) => {
    if (!id || host.session) return;
    const storage = boot?.scopeStorage.value;
    host.attach(createChat(id, storage?.scope.userId === id ? storage : null, host.notify));
  },
  { immediate: true },
);
const foreground = computed(
  () => props.visible && !host.locked && shown.value && (props.isForeground?.() ?? true),
);
function measureMembers() {
  const width = root.value?.clientWidth ?? 0;
  narrow.value = width > 0 && width <= 630;
}
function closeMembers(restoreFocus = true) {
  if (!members.value) return;
  members.value = false;
  if (restoreFocus)
    void nextTick(() => {
      if (!members.value && foreground.value) memberToggle.value?.focus({ preventScroll: true });
    });
}
function toggleMembers() {
  if (members.value) {
    closeMembers();
    return;
  }
  members.value = true;
  void nextTick(() => {
    if (members.value && foreground.value) memberClose.value?.focus({ preventScroll: true });
  });
}
function dismissMembersOnEscape(event: KeyboardEvent) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    !members.value ||
    !foreground.value
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  closeMembers();
}
onMounted(() => {
  const element = root.value;
  if (!element) return;
  measureMembers();
  if (typeof ResizeObserver !== 'undefined') {
    memberResize = new ResizeObserver(measureMembers);
    memberResize.observe(element);
  }
  // 不监听整个页面；窗口内最深处先处理按键，如输入区 @ 候选。
  memberKeyTarget = element.closest<HTMLElement>('[data-window-frame]') ?? element;
  memberKeyTarget.addEventListener('keydown', dismissMembersOnEscape);
});
watch(
  [foreground, () => chat.value?.phase, () => auth.userId],
  ([active, phase, userId], previous) => {
    if (!active || phase !== 'connected' || userId !== previous[2]) closeMembers(false);
  },
);
watchEffect(() => {
  const room = chat.value;
  if (room) room.reading = foreground.value && auth.isVerified;
});
function visibleMessage(el: HTMLElement) {
  const top = el.getBoundingClientRect().top;
  return Array.from(el.querySelectorAll<HTMLElement>('[data-message]')).find(
    (node) => node.getBoundingClientRect().bottom > top,
  );
}
function scroll() {
  const room = chat.value,
    el = list.value;
  if (!room || !el?.clientHeight || !props.visible || room.loading) return;
  room.atBottom = el.scrollHeight - el.clientHeight - el.scrollTop < 24;
  if (!room.atBottom || room.after) {
    room.anchor = visibleMessage(el)?.dataset.message ?? '';
  } else room.anchor = '';
  room.markRead();
}
function bottom() {
  const el = list.value;
  if (!el) return;
  el.scrollTop = el.scrollHeight;
  scroll();
}
watch(
  [foreground, () => chat.value?.items.at(-1)?.id, () => chat.value?.phase],
  () => {
    const room = chat.value;
    if (!room || room.target || !props.visible) return;
    if (room.atBottom && !room.after) bottom();
    else if (room.anchor && room.phase === 'connected' && room.restoreAnchor) {
      room.restoreAnchor = false;
      find(room.anchor)?.scrollIntoView({ block: 'start' });
      scroll();
    }
  },
  { flush: 'post', immediate: true },
);
watch(list, (el, _, cleanup) => {
  if (!el) return;
  if (chat.value?.atBottom && !chat.value.target) bottom();
  else if (chat.value?.anchor) find(chat.value.anchor)?.scrollIntoView({ block: 'start' });
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    if (chat.value?.atBottom) bottom();
    else scroll();
  });
  observer.observe(el);
  cleanup(() => observer.disconnect());
});
async function page(direction: 'before' | 'after' | 'latest') {
  const room = chat.value,
    el = list.value;
  if (!el || !room) return;
  const anchor = visibleMessage(el);
  const top = anchor?.getBoundingClientRect().top;
  if (!(await room.load(direction))) return;
  await nextTick();
  if (room !== chat.value) return;
  if (direction === 'latest') bottom();
  else {
    if (anchor?.isConnected && top !== undefined)
      el.scrollTop += anchor.getBoundingClientRect().top - top;
    scroll();
  }
}
function find(id: string) {
  return list.value?.querySelector<HTMLElement>('[data-message="' + CSS.escape(id) + '"]');
}
async function locate(id: string) {
  const room = chat.value;
  if (!room) return;
  if (!find(id) && !(await room.load('context', id))) return;
  await nextTick();
  if (room !== chat.value) return;
  highlighted.value = id;
  clearTimeout(highlightTimer);
  highlightTimer = window.setTimeout(() => {
    highlighted.value = '';
  }, 2400);
  find(id)?.scrollIntoView({ block: 'center' });
  scroll();
}
watch(
  [() => chat.value?.target, () => chat.value?.phase, () => chat.value?.loading, foreground, list],
  async () => {
    const room = chat.value;
    if (
      !room?.target ||
      room.loading ||
      !foreground.value ||
      !list.value ||
      room.phase !== 'connected'
    )
      return;
    const id = room.target;
    room.target = '';
    await locate(id);
  },
  { flush: 'post' },
);
function reply(item: ChatMessage) {
  if (chat.value) chat.value.reply = { ...quote(item), nickname: nameFor(item) };
  composer.value?.focus();
}
function mention(person: ChatParticipant) {
  closeMembers(false);
  // Composer 在 DOM 更新后才聚焦，此时窄窗抽屉已解除输入区的 inert。
  composer.value?.mention(person);
}
const profiles = computed(() => {
  const people = new Map<string, ChatParticipant>();
  for (const item of chat.value?.items ?? []) {
    people.set(item.userId, {
      id: item.userId,
      nickname: item.nickname,
      avatarRevision: item.avatarRevision,
    });
  }
  for (const person of chat.value?.people ?? []) people.set(person.id, person);
  return people;
});
const avatars = useChatAvatars(profiles);
const duplicateNames = computed(() => {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const { nickname } of profiles.value.values()) {
    if (names.has(nickname)) duplicates.add(nickname);
    names.add(nickname);
  }
  return duplicates;
});
function nameFor(item: ChatMessage) {
  return profiles.value.get(item.userId)?.nickname ?? item.nickname;
}
function author(item: ChatMessage) {
  const name = nameFor(item);
  const suffix = duplicateNames.value.has(name) ? ' #' + item.userId.slice(-6) : '';
  return name + suffix + (item.userId === auth.userId ? t('chat.self') : '');
}
const rendered = new WeakMap<ChatMessage, string>();
function html(item: ChatMessage) {
  if (!rendered.has(item))
    rendered.set(
      item,
      parseChatMarkdown(item.content, item.mentions, auth.userId ?? undefined).html,
    );
  return rendered.get(item);
}
const date = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
function tint(seed: string) {
  return 'hsl(' + (parseInt(seed.slice(-4), 16) % 360) + ' 48% 45%)';
}
</script>
<template>
  <section ref="root" class="chat" @wheel.stop>
    <div v-if="!auth.isVerified || !chat" class="empty">
      <AppIcon name="chat" size="76px" /><strong>{{ t('chat.room') }}</strong>
      <p>{{ t(auth.userId ? 'chat.offline' : 'chat.login') }}</p>
      <button
        class="meowv-os-primary-button"
        @click="auth.userId ? auth.refreshProfile() : login()"
      >
        {{ t(auth.userId ? 'common.retry' : 'auth.loginTab') }}
      </button>
    </div>
    <template v-else>
      <header>
        <AppIcon name="chat" size="36px" />
        <div class="flex-1">
          <strong>{{ t('chat.room') }}</strong><small
            :class="{ online: chat.phase === 'connected' }"
            >{{ t('chat.' + chat.phase) }}</small
          >
        </div>
        <button
          v-if="chat.phase === 'connected'"
          ref="memberToggle"
          type="button"
          class="meowv-os-control-glow"
          :aria-expanded="members"
          :aria-controls="members ? membersId : undefined"
          @click="toggleMembers"
        >
          <UiIcon name="user" :size="17" />{{ t('chat.online', { count: chat.people.length }) }}
        </button>
        <button
          v-if="['disconnected', 'unavailable', 'stopped'].includes(chat.phase)"
          class="retry"
          @click="chat.connect"
        >
          {{ t('chat.retry') }}
        </button>
        <button v-else :title="t('chat.live')" @click="chat.stop">{{ t('chat.stop') }}</button>
      </header>
      <div class="body">
        <main :inert="memberDrawer || undefined">
          <div ref="timeline" class="timeline">
            <div
              class="feed"
              ref="list"
              @scroll.passive="scroll"
              tabindex="0"
              :aria-label="t('chat.room')"
            >
              <button
                v-if="chat.before && chat.phase === 'connected'"
                class="more"
                :disabled="chat.loading"
                @click="page('before')"
              >
                {{ t('chat.older') }}
              </button>
              <div v-if="!chat.items.length" class="empty">
                <UiIcon name="messages" :size="42" />
                <strong>{{
                  t(chat.phase === 'connected' ? 'chat.empty' : 'chat.' + chat.phase)
                }}</strong>
                <p v-if="chat.phase === 'connected'">{{ t('chat.first') }}</p>
              </div>
              <article
                v-for="item in chat.items"
                :key="item.id"
                :data-message="item.id"
                :class="{ self: item.userId === auth.userId, highlight: highlighted === item.id }"
              >
                <img
                  v-if="avatars.has(item.userId)"
                  class="avatar"
                  :src="avatars.get(item.userId)"
                  alt=""
                />
                <span v-else class="avatar" :style="{ background: tint(item.userId) }">{{
                  Array.from(nameFor(item))[0]
                }}</span>
                <div class="message">
                  <div class="byline">
                    <b>{{ author(item) }}</b><time>{{
                      date.format(new Date(item.createdAt))
                    }}</time>
                    <button
                      v-if="!item.deleted"
                      type="button"
                      class="meowv-os-control-glow"
                      :aria-label="t('chat.replyTo', { name: author(item) })"
                      @click="reply(item)"
                    >
                      {{ t('chat.reply') }}
                    </button>
                  </div>
                  <small v-if="item.deleted">{{ t('chat.deleted') }}</small>
                  <div v-else class="bubble">
                    <button
                      v-if="item.reply"
                      class="quote meowv-os-control-glow"
                      :disabled="item.reply.unavailable"
                      @click="locate(item.reply.id)"
                    >
                      {{
                        item.reply.unavailable
                          ? t('chat.missing')
                          : item.reply.deleted
                            ? t('chat.deleted')
                            : item.reply.nickname + ' · ' + item.reply.content
                      }}
                    </button>
                    <div class="text" v-html="html(item)" />
                  </div>
                </div>
              </article>
              <button
                v-if="chat.after && chat.phase === 'connected'"
                class="more"
                :disabled="chat.loading"
                @click="page('after')"
              >
                {{ t('chat.newer') }}
              </button>
            </div>
            <div
              v-if="!mentionOpen && chat.phase === 'connected' && (chat.after || !chat.atBottom)"
              class="jump"
            >
              <button class="latest" :disabled="chat.loading" @click="page('latest')">
                <UiIcon name="chevron-down" :size="15" />{{
                  t(chat.hasNew || chat.unread.size ? 'chat.new' : 'chat.latest')
                }}
              </button>
            </div>
          </div>
          <button v-if="chat.error" class="error" @click="chat.error = ''">
            {{ chat.error }} ×
          </button>
          <ChatComposer
            ref="composer"
            :room="chat"
            :avatars="avatars"
            :choice-target="timeline"
            @mention-open="mentionOpen = $event"
          />
        </main>
        <div
          v-if="memberDrawer"
          class="member-scrim"
          aria-hidden="true"
          @pointerdown.prevent
          @click.stop="closeMembers()"
        />
        <aside
          v-if="members && chat.phase === 'connected'"
          :id="membersId"
          :aria-labelledby="membersTitleId"
          :class="{ 'member-drawer': memberDrawer }"
        >
          <div class="members-heading">
            <strong :id="membersTitleId">{{ t('chat.members') }}</strong>
            <button
              ref="memberClose"
              type="button"
              class="meowv-os-control-glow"
              :aria-label="t('chat.closeMembers')"
              @click="closeMembers()"
            >
              <UiIcon name="close" :size="16" />
            </button>
          </div>
          <button
            v-for="person in chat.people"
            :key="person.id"
            :disabled="person.id === auth.userId"
            :title="t('chat.at', { name: person.nickname })"
            @click="mention(person)"
          >
            <img
              v-if="avatars.has(person.id)"
              class="avatar"
              :src="avatars.get(person.id)"
              alt=""
            />
            <span v-else class="avatar" :style="{ background: tint(person.id) }">{{
              Array.from(person.nickname)[0]
            }}</span>
            <span class="truncate">{{ person.nickname }}</span><small>{{
              person.id === auth.userId ? t('chat.me') : '#' + person.id.slice(-6)
            }}</small>
          </button>
        </aside>
      </div>
    </template>
  </section>
</template>
<style scoped>
.chat,
main,
.empty {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
.chat {
  height: 100%;
  font-size: 13px;
  color: var(--text);
  container-type: inline-size;
  overflow: hidden;
}
.empty {
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-muted);
  min-height: 140px;
}
.empty strong {
  font-size: 16px;
  color: var(--text);
}
header,
.body,
article,
button,
.byline {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  padding: 10px 15px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
header strong {
  font-size: 14px;
}
small,
time,
.byline button {
  font-size: 11px;
  color: var(--text-muted);
}
header small {
  display: block;
  margin-top: 2px;
}
header small:before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
  margin-right: 5px;
}
header .online:before {
  background: #26b674;
}
button {
  padding: 6px 8px;
  border-radius: 8px;
  gap: 5px;
}
button:enabled:hover,
button[aria-expanded='true'] {
  background: var(--meowv-os-selected);
}
.retry,
.more,
.latest {
  color: var(--meowv-os-accent);
}
.body,
main,
.timeline,
.feed {
  flex: 1;
  min-height: 0;
  position: relative;
}
.body {
  align-items: stretch;
  gap: 0;
}
main {
  background: var(--surface);
}
.timeline {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}
.feed,
aside {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 12px 18px;
  overflow-anchor: none;
}
.feed > .empty {
  height: 100%;
}
.more {
  margin: auto;
}
article {
  align-items: flex-start;
  margin: 0 -6px;
  padding: 7px 6px;
  gap: 10px;
  border-radius: 12px;
}
.highlight {
  background: color-mix(in srgb, var(--meowv-os-accent) 9%, var(--surface));
}
.self,
.self .byline {
  flex-direction: row-reverse;
}
.avatar {
  object-fit: cover;
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: white;
  font-weight: 650;
}
.message {
  min-width: 0;
  max-width: 78%;
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  gap: 4px;
}
.self .message {
  align-items: flex-end;
}
.byline {
  max-width: 100%;
  min-height: 18px;
}
.byline b {
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.byline time,
.byline button {
  white-space: nowrap;
  flex: none;
}
.byline button {
  justify-content: center;
  min-width: var(--control-size-compact);
  min-height: var(--control-size-compact);
  padding: 2px 4px;
}
@media (pointer: coarse) {
  .byline button {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
.message button:focus-visible:not(:disabled) {
  background-color: var(--meowv-os-focus);
  color: var(--text);
}
@media (forced-colors: active) {
  .message button:focus-visible:not(:disabled) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
}
.bubble {
  border-radius: 4px 15px 15px;
  padding: 9px 13px;
  background: color-mix(in srgb, var(--text) 6%, var(--surface));
  max-width: 100%;
  user-select: text;
  overflow-wrap: anywhere;
  line-height: 1.6;
  font-size: 14px;
}
.self .bubble {
  border-radius: 15px 4px 15px 15px;
  background: color-mix(in srgb, var(--meowv-os-accent) 17%, var(--surface));
}
.quote {
  display: block;
  font-size: 12px;
  max-width: 100%;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  padding: 4px 8px;
  margin-bottom: 6px;
  background: var(--meowv-os-input-bg);
  border-left: 2px solid var(--meowv-os-accent);
  border-radius: 3px;
}
.text :deep(a) {
  color: var(--meowv-os-accent);
  text-decoration: underline;
}
.text :deep(.chat-mention-token) {
  font-weight: 650;
  color: var(--meowv-os-accent);
}
.text :deep(pre),
.text :deep(code) {
  font-size: 12px;
  background: var(--meowv-os-input-bg);
  border-radius: 5px;
  padding: 2px 4px;
}
.text :deep(pre) {
  overflow: auto;
  padding: 9px;
}
.text :deep(ol),
.text :deep(ul) {
  padding-left: 20px;
  list-style: revert;
}
.text :deep(blockquote) {
  border-left: 3px solid var(--text-muted);
  padding-left: 10px;
}
.text :deep(:is(h1, h2, h3)) {
  font-weight: 700;
  font-size: 1.15em;
}
.jump {
  position: relative;
  flex: none;
  align-self: center;
}
.latest {
  position: absolute;
  bottom: 8px;
  z-index: 1;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  background: var(--surface);
  box-shadow: 0 2px 12px #0002;
}
.error {
  align-self: center;
  color: light-dark(#b42318, #ffafa1);
}
aside {
  width: 212px;
  flex: none;
  padding: 16px 10px;
  border-left: 1px solid var(--meowv-os-divider);
}
.members-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline-start: 8px;
  margin-bottom: var(--space-2);
}
.members-heading button {
  display: grid;
  place-items: center;
  width: var(--control-size-compact);
  height: var(--control-size-compact);
  padding: 0;
}
aside > button {
  width: 100%;
  gap: 9px;
}
aside small {
  margin-left: auto;
}
.member-scrim {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: var(--meowv-os-scrim);
}
.member-drawer {
  position: absolute;
  inset: 0 0 0 auto;
  max-width: calc(100% - var(--control-size-touch));
  background: var(--surface);
  z-index: 3;
  box-shadow: var(--panel-shadow);
}
@media (pointer: coarse) {
  .members-heading button {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
@container (max-width:630px) {
  header {
    gap: 4px;
    padding: 9px;
  }
  header button {
    padding: 5px;
  }
  .feed {
    padding: 9px;
  }
}
</style>

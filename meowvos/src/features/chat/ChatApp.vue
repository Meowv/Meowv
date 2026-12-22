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
import { showToast } from '@/shared/composables/useToast';
import { useAuthStore } from '@/features/account';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { defaultT as t } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { AppIcon, UiIcon } from '@/shared/icons';
import { useWindowCommands, windowCommandButton } from '@/shared/windows/commands';
import { useChatHost } from './host';
import { createChat } from './session';
import { useMessageRows } from './messageRows';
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
const narrow = ref(window.innerWidth <= 630);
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
const MEMBER_COMMAND = 'view.toggle-members';
const hasCommandHost = useWindowCommands(
  () =>
    auth.isVerified && chat.value?.phase === 'connected'
      ? [
          {
            id: MEMBER_COMMAND,
            section: 'view',
            label: t(members.value ? 'chat.closeMembers' : 'chat.showMembers'),
            icon: 'user',
            expanded: members.value,
            controls: members.value ? membersId : undefined,
            placement: narrow.value ? undefined : 'trailing',
            invoke: toggleMembers,
          },
        ]
      : [],
  () => JSON.stringify([auth.userId, auth.sessionGeneration, chat.value?.phase]),
);
const membersInTitle = computed(() => hasCommandHost && !narrow.value);
function membersTrigger() {
  return membersInTitle.value
    ? windowCommandButton(memberKeyTarget, MEMBER_COMMAND)
    : memberToggle.value;
}
function measureMembers() {
  const width = root.value?.clientWidth ?? 0;
  if (!width) return;
  const hadTriggerFocus = membersTrigger() === document.activeElement;
  const next = width <= 630;
  if (narrow.value === next) return;
  narrow.value = next;
  if (hadTriggerFocus && foreground.value)
    void nextTick(() => {
      if (foreground.value && document.activeElement === document.body)
        membersTrigger()?.focus({ preventScroll: true });
    });
}
function closeMembers(restoreFocus = true) {
  if (!members.value) return;
  members.value = false;
  if (restoreFocus)
    void nextTick(() => {
      if (!members.value && foreground.value) membersTrigger()?.focus({ preventScroll: true });
    });
}
function toggleMembers() {
  if (!foreground.value || chat.value?.phase !== 'connected') return;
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
async function recoverMessage(retry: boolean) {
  const room = chat.value;
  if (!room) return;
  const action = room.retryLoad;
  room.error = '';
  room.retryLoad = undefined;
  if (retry && action) {
    if (action.direction === 'context') {
      if (action.id) await locate(action.id);
    } else await page(action.direction);
  }
  await nextTick();
  if (chat.value === room && document.activeElement === document.body)
    list.value?.focus({ preventScroll: true });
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
async function copyMessageId(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    showToast(t('chat.copiedId'));
  } catch {
    showToast(t('chat.messageId', { id }));
  }
}
function reply(item: ChatMessage) {
  if (chat.value) chat.value.reply = { ...quote(item), nickname: nameFor(item) };
  composer.value?.focus();
}
function mention(person: ChatParticipant) {
  closeMembers(false);
  // Composer 在 DOM 更新后才聚焦，此时窄窗抽屉已解除输入区的 inert。
  composer.value?.mention(person);
}
const { nameFor, author, html, avatars, date, messageRows, tint } = useMessageRows(chat);
</script>
<template>
  <section ref="root" class="chat" @wheel.stop>
    <AppContentState
      v-if="!auth.isVerified || !chat"
      class="chat-gate"
      app-icon="chat"
      :kind="auth.userId ? 'error' : 'empty'"
      :label="t('chat.room')"
      :detail="t(auth.userId ? 'chat.offline' : 'chat.login')"
      :action-label="t(auth.userId ? 'common.retry' : 'auth.loginTab')"
      @action="auth.userId ? auth.refreshProfile() : login()"
    />
    <template v-else>
      <header class="room-bar">
        <AppIcon name="chat" size="24px" />
        <div class="room-identity">
          <strong>{{ t('chat.room') }}</strong><small role="status" :class="chat.phase">{{
            t('chat.' + chat.phase)
          }}</small>
        </div>
        <span v-if="chat.phase === 'connected' && membersInTitle" class="room-online">
          {{ t('chat.online', { count: chat.people.length }) }}
        </span>
        <button
          v-if="chat.phase === 'connected' && !membersInTitle"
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
          class="retry meowv-os-control-glow"
          @click="chat.connect"
        >
          {{ t('chat.retry') }}
        </button>
        <button
          v-else
          class="disconnect meowv-os-control-glow"
          :title="t('chat.live')"
          @click="chat.stop"
        >
          {{ t('chat.stop') }}
        </button>
      </header>
      <div class="body">
        <main :inert="memberDrawer || undefined">
          <div ref="timeline" class="timeline">
            <div
              class="feed"
              role="log"
              aria-live="off"
              :aria-busy="chat.loading || undefined"
              ref="list"
              @scroll.passive="scroll"
              tabindex="0"
              :aria-label="t('chat.room')"
            >
              <button
                v-if="chat.before && chat.phase === 'connected'"
                class="more meowv-os-control-glow"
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
                v-for="{ item, grouped } in messageRows"
                :key="item.id"
                :data-message="item.id"
                :class="{
                  grouped,
                  self: item.userId === auth.userId,
                  highlight: highlighted === item.id,
                }"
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
                    <b :title="author(item)">{{ author(item) }}</b><button
                      type="button"
                      class="message-id meowv-os-control-glow"
                      :title="t('chat.copyId')"
                      :aria-label="t('chat.copyId') + ' · ' + date.format(new Date(item.createdAt))"
                      @click="copyMessageId(item.id)"
                    >
                      <time :datetime="item.createdAt">{{
                        date.format(new Date(item.createdAt))
                      }}</time>
                    </button>
                  </div>
                  <small v-if="item.deleted">{{ t('chat.deleted') }}</small>
                  <div v-else class="message-content">
                    <button
                      type="button"
                      class="reply-action meowv-os-control-glow"
                      :aria-label="t('chat.replyTo', { name: author(item) })"
                      :title="t('chat.reply')"
                      @click="reply(item)"
                    >
                      <UiIcon name="message-reply" :size="16" />
                    </button>
                    <div class="bubble">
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
                </div>
              </article>
              <button
                v-if="chat.after && chat.phase === 'connected'"
                class="more meowv-os-control-glow"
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
              <button
                aria-live="polite"
                aria-atomic="true"
                class="latest"
                :disabled="chat.loading"
                @click="page('latest')"
              >
                <UiIcon name="chevron-down" :size="15" />{{
                  chat.unread.size
                    ? t('chat.unreadCount', { count: chat.unread.size })
                    : t(chat.hasNew ? 'chat.new' : 'chat.latest')
                }}
              </button>
            </div>
          </div>
          <div v-if="chat.error" class="error">
            <span role="alert">{{ chat.error }}</span>
            <button
              v-if="chat.retryLoad && chat.phase === 'connected'"
              class="meowv-os-secondary-button"
              @click="recoverMessage(true)"
            >
              {{ t('common.retry') }}
            </button>
            <button
              class="meowv-os-control-glow"
              :aria-label="t('chat.dismissError')"
              @click="recoverMessage(false)"
            >
              <UiIcon name="close" :size="16" />
            </button>
          </div>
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
            class="meowv-os-list-row"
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
  --chat-track: 960px;
  --chat-gutter: var(--space-4);
  --chat-target: var(--control-size-compact);
  height: 100%;
  font-size: var(--text-control-size);
  color: var(--text);
  container-type: inline-size;
  overflow: hidden;
}
.chat-gate {
  flex: 1;
  overflow: auto;
}
.empty {
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: min(140px, 100%);
  padding: var(--space-3);
  gap: var(--space-2);
  color: var(--text-muted);
  text-align: center;
}
.empty strong {
  font-size: var(--text-headline-size);
  font-weight: var(--font-weight-semibold);
  color: var(--text);
}
.empty .meowv-os-primary-button {
  margin-top: var(--space-1);
}
.room-bar,
.body,
article,
.byline {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.room-bar {
  flex: none;
  min-height: 44px;
  padding: var(--space-1) var(--chat-gutter);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.room-identity {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.room-identity strong {
  min-width: 0;
  font-size: var(--text-body-size);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small,
time {
  font-size: var(--text-caption-size);
  color: var(--text-muted);
}
.room-identity small {
  flex: none;
  font-weight: 500;
  line-height: 16px;
}
.room-identity small::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-inline-end: 5px;
  vertical-align: 1px;
  background: currentColor;
  border-radius: 50%;
}
.room-identity .connected {
  color: var(--meowv-os-success);
}
.room-identity :is(.disconnected, .unavailable) {
  color: var(--meowv-os-danger);
}
.room-bar button,
.more,
.latest,
.error {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  gap: var(--space-1);
  min-height: var(--chat-target);
  padding: 0 var(--space-2);
  border-radius: var(--radius-control-compact);
  white-space: nowrap;
}
.room-online {
  flex: none;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  white-space: nowrap;
}
.room-bar .disconnect {
  color: var(--text-muted);
}
.room-bar button:focus-visible:not(:disabled) {
  background: var(--meowv-os-focus);
  color: var(--text);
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
  overflow-anchor: none;
}
.feed {
  padding: var(--space-2) var(--chat-gutter);
}
.feed:focus-visible {
  box-shadow: inset 0 0 0 2px var(--meowv-os-focus);
}
.feed > .empty {
  height: 100%;
}
.more {
  display: flex;
  margin-inline: auto;
}
article {
  width: min(100%, var(--chat-track));
  align-items: flex-start;
  margin-inline: auto;
  padding-block: 6px;
  border-radius: var(--radius-card);
}
article.grouped {
  padding-top: 0;
}
article.grouped > .avatar {
  visibility: hidden;
}
.highlight {
  background: color-mix(in srgb, var(--meowv-os-accent) 11%, var(--surface));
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
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: white;
  font-weight: var(--font-weight-semibold);
}
.message {
  display: flex;
  min-width: 0;
  max-width: min(88%, calc(640px + var(--chat-target) + var(--space-1)));
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.self .message {
  align-items: flex-end;
}
.byline {
  max-width: 100%;
  min-height: 18px;
  line-height: 18px;
}
.byline b {
  font-size: var(--text-caption-size);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.byline .message-id {
  min-height: 24px;
  border-radius: var(--radius-control-compact);
}
.byline time {
  white-space: nowrap;
  flex: none;
}
.message-content {
  display: flex;
  flex-direction: row-reverse;
  align-items: flex-start;
  gap: var(--space-1);
  max-width: 100%;
  min-width: 0;
}
.self .message-content {
  flex-direction: row;
}
.reply-action {
  display: grid;
  place-items: center;
  width: var(--chat-target);
  height: var(--chat-target);
  flex: none;
  color: var(--text-muted);
}
@media (hover: hover) and (pointer: fine) {
  .reply-action {
    opacity: 0.72;
  }
  article:hover .reply-action,
  article:focus-within .reply-action {
    opacity: 1;
  }
}
.message button:focus-visible:not(:disabled) {
  background-color: var(--meowv-os-focus);
  color: var(--text);
}
@media (forced-colors: active) {
  .reply-action {
    opacity: 1;
  }
  .chat button:focus-visible:not(:disabled) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
  .feed:focus-visible {
    forced-color-adjust: none;
    background: Canvas;
    color: CanvasText;
    box-shadow: inset 0 0 0 2px Highlight;
  }
  .feed:focus-visible > * {
    forced-color-adjust: auto;
  }
}
.bubble {
  min-width: 0;
  max-width: min(78cqi, 640px);
  padding: var(--space-2) var(--space-3);
  border-radius: 4px var(--radius-card) var(--radius-card);
  background: color-mix(in srgb, var(--text) 6%, var(--surface));
  user-select: text;
  overflow-wrap: anywhere;
  line-height: 22px;
  font-size: var(--text-body-size);
}
.self .bubble {
  border-radius: var(--radius-card) 4px var(--radius-card) var(--radius-card);
  background: color-mix(in srgb, var(--meowv-os-accent) 13%, var(--surface));
}
.quote {
  display: block;
  font-size: var(--text-caption-size);
  max-width: 100%;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  padding: var(--space-1) var(--space-2);
  margin-bottom: var(--space-1);
  color: var(--text-muted);
  background: var(--meowv-os-input-bg);
  border-inline-start: 2px solid var(--meowv-os-accent);
  border-radius: 4px;
}
.quote:hover:not(:disabled) {
  background: var(--meowv-os-hover);
  color: var(--text);
}
.text :deep(a) {
  color: var(--meowv-os-accent);
  text-decoration: underline;
}
.text :deep(.chat-mention-token) {
  font-weight: var(--font-weight-semibold);
  color: var(--meowv-os-accent);
}
.text :deep(pre),
.text :deep(code) {
  font-size: var(--text-caption-size);
  background: var(--meowv-os-input-bg);
  border-radius: 5px;
  padding: 2px var(--space-1);
}
.text :deep(pre) {
  overflow: auto;
  margin-block: var(--space-1);
  padding: var(--space-2);
}
.text :deep(ol),
.text :deep(ul) {
  padding-inline-start: 20px;
  list-style: revert;
}
.text :deep(blockquote) {
  border-inline-start: 3px solid var(--text-muted);
  padding-inline-start: var(--space-2);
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
  bottom: var(--space-2);
  z-index: 1;
  left: 50%;
  transform: translateX(-50%);
  background: var(--surface);
  box-shadow: var(--tile-shadow);
}
.latest:hover:not(:disabled),
.latest:focus-visible:not(:disabled) {
  background: var(--surface);
  box-shadow:
    inset 0 0 0 2px var(--meowv-os-focus),
    var(--tile-shadow);
}
.error button {
  min-width: var(--chat-target);
  min-height: var(--chat-target);
  display: grid;
  place-items: center;
}
.error {
  align-self: center;
  max-width: 100%;
  white-space: normal;
  color: var(--meowv-os-danger);
}
aside {
  width: 212px;
  flex: none;
  padding: var(--space-2);
  border-inline-start: 1px solid var(--meowv-os-divider);
}
.members-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline-start: var(--space-2);
  margin-bottom: var(--space-1);
}
.members-heading button {
  display: grid;
  place-items: center;
  width: var(--chat-target);
  height: var(--chat-target);
}
aside > button {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: max(40px, var(--chat-target));
  padding: 0 var(--space-2);
  gap: var(--space-2);
  text-align: start;
}
aside .avatar {
  width: 24px;
  height: 24px;
}
aside small {
  margin-inline-start: auto;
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
  width: min(240px, calc(100% - var(--control-size-touch)));
  background: var(--surface);
  z-index: 3;
  box-shadow: var(--panel-shadow);
}
@media (pointer: coarse) {
  .chat {
    --chat-target: var(--control-size-touch);
  }
}
@container (max-width: 630px) {
  .room-bar,
  .body {
    --chat-gutter: var(--space-2);
  }
  .room-bar,
  .room-identity {
    gap: var(--space-1);
  }
  .room-bar {
    padding-block: 0;
  }
  .room-identity {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }
  .room-identity strong {
    max-width: 100%;
  }
}
</style>

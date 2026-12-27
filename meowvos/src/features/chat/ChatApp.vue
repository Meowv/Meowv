<script setup lang="ts">
import {
  computed,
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
import { defaultT as t } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import { UiIcon } from '@/shared/icons';
import { useWindowCommands, windowCommandButton } from '@/shared/windows/commands';
import { useChatHost } from './host';
import { useMessageRows } from './messageRows';
import { quote } from './timeline';
import ChatWelcome from './ChatWelcome.vue';
import ChatComposer from './ChatComposer.vue';
import type { ChatMessage, ChatParticipant } from '@/core/api/types';
const props = defineProps<{ visible: boolean; isForeground?: () => boolean; login: () => void }>();
const auth = useAuthStore();
const host = useChatHost();
const chat = computed(() => host.session);
const list = ref<HTMLElement>();
const timeline = ref<HTMLElement>();
const mentionOpen = ref(false);
const composer = ref<InstanceType<typeof ChatComposer>>();
const root = ref<HTMLElement>();
const memberToggle = ref<HTMLButtonElement>();
const membersTitleId = useId();
const {
  state: sidebar,
  sidebarVisible: members,
  drawerVisible: memberDrawer,
  sidebarId: membersId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'chat', root, narrowWidth: 630, defaultOpen: false });
const memberPanel = ref<HTMLElement>();
const membersMounted = useSidebarPresence(members, memberPanel);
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
  memberKeyTarget?.removeEventListener('keydown', dismissMembersOnEscape);
  clearTimeout(highlightTimer);
  document.removeEventListener('visibilitychange', updateVisibility);
  window.removeEventListener('focus', updateVisibility);
  window.removeEventListener('blur', updateVisibility);
  if (chat.value) chat.value.reading = false;
});
const foreground = computed(
  () => props.visible && !host.locked && shown.value && (props.isForeground?.() ?? true),
);
const announce = ref(true);
const arrivals = ref(0);
watch(
  () => chat.value?.liveArrivals,
  (count, previous) => {
    if (
      announce.value &&
      foreground.value &&
      count !== undefined &&
      previous !== undefined &&
      count > previous
    )
      arrivals.value += count - previous;
  },
  { flush: 'sync' },
);
watch([foreground, announce, () => auth.userId, () => chat.value?.phase], () => {
  arrivals.value = 0;
});
const MEMBER_COMMAND = 'view.toggle-sidebar';
const hasCommandHost = useWindowCommands(
  () =>
    auth.isVerified && chat.value?.phase === 'connected'
      ? [
          {
            id: 'view.chat-announcements',
            section: 'view',
            label: t(announce.value ? 'chat.muteAnnouncements' : 'chat.enableAnnouncements'),
            invoke: () => {
              announce.value = !announce.value;
            },
          },
          {
            id: MEMBER_COMMAND,
            section: 'view',
            label: t(members.value ? 'chat.closeMembers' : 'chat.showMembers'),
            icon: 'layout-sidebar',
            expanded: members.value,
            controls: members.value ? membersId.value : undefined,
            placement: 'leading',
            invoke: toggleMembers,
          },
        ]
      : [],
  () => JSON.stringify([auth.userId, auth.sessionGeneration, chat.value?.phase]),
  () =>
    auth.isVerified && chat.value?.phase === 'connected'
      ? t('chat.room') + ' · ' + t('chat.online', { count: chat.value.people.length })
      : undefined,
);

function membersTrigger() {
  return hasCommandHost ? windowCommandButton(memberKeyTarget, MEMBER_COMMAND) : memberToggle.value;
}
function closeMembers() {
  if (!members.value) return;
  sidebar.setSidebar(false);
  if (!sidebar.narrow)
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
  sidebar.setSidebar(true);
  void nextTick(() => {
    const panel = memberPanel.value;
    if (!members.value || !foreground.value || !panel) return;
    const target = panel.querySelector<HTMLButtonElement>('button:enabled') ?? panel;
    target.focus({ preventScroll: true });
  });
}
function dismissMembersOnEscape(event: KeyboardEvent) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    sidebar.narrow ||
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
  // 不监听整个页面；窗口内最深处先处理按键，如输入区 @ 候选。
  memberKeyTarget = element.closest<HTMLElement>('[data-window-frame]') ?? element;
  memberKeyTarget.addEventListener('keydown', dismissMembersOnEscape);
});
watch(
  [foreground, () => chat.value?.phase, () => auth.userId],
  ([active, phase, userId], previous) => {
    if (!active || phase !== 'connected' || userId !== previous[2]) closeDrawer();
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
  if (direction === 'latest' && !room.after) {
    bottom();
    return;
  }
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
async function copyMessage(item: ChatMessage, idOnly = false) {
  try {
    await navigator.clipboard.writeText(idOnly ? item.id : item.content);
    if (!idOnly) showToast(t('chat.copied'));
  } catch {
    if (!idOnly) showToast(t('chat.copyFailed'));
  }
}
function reply(item: ChatMessage) {
  if (chat.value) chat.value.reply = { ...quote(item), nickname: nameFor(item) };
  composer.value?.focus();
}
function mention(person: ChatParticipant) {
  closeDrawer();
  // Composer 在 DOM 更新后才聚焦，此时窄窗抽屉已解除输入区的 inert。
  composer.value?.mention(person);
}
function quickReply(event: MouseEvent, item: ChatMessage) {
  if ((event.target as Element).closest('a,button,pre,code')) return;
  window.getSelection()?.removeAllRanges();
  reply(item);
}
function showActions(event: MouseEvent) {
  if (
    (event.target as Element).closest('a,button,pre,code') ||
    !window.matchMedia('(pointer: coarse)').matches
  )
    return;
  event.preventDefault();
  (event.currentTarget as HTMLElement)
    .querySelector<HTMLButtonElement>('.reply-action')
    ?.focus({ preventScroll: true });
}
watch(
  () => chat.value?.items.at(-1)?.id,
  (id, previous) => {
    const room = chat.value;
    if (
      !id ||
      !room?.atBottom ||
      !foreground.value ||
      room.phase !== 'connected' ||
      room.target ||
      room.items.at(-2)?.id !== previous
    )
      return;
    const element = find(id);
    if (element?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      element.animate(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 160, easing: 'ease-out' },
      );
  },
  { flush: 'post' },
);
const { nameFor, author, html, avatars, messageRows, tint, duplicateNames } = useMessageRows(chat);
</script>
<template>
  <section ref="root" class="chat" @wheel.stop>
    <ChatWelcome v-if="!auth.isVerified && !auth.userId" @login="login" />
    <AppContentState
      v-else-if="!auth.isVerified"
      class="chat-gate"
      app-icon="chat"
      kind="error"
      :label="t('chat.room')"
      :detail="t('chat.offline')"
      :action-label="t('common.retry')"
      @action="auth.refreshProfile()"
    />
    <AppContentState
      v-else-if="!chat"
      class="chat-gate"
      app-icon="chat"
      :kind="host.loadFailed ? 'error' : 'loading'"
      :label="t(host.loadFailed ? 'chat.unavailable' : 'chat.connecting')"
      :action-label="host.loadFailed ? t('common.retry') : undefined"
      @action="host.loadFailed = false"
    />
    <template v-else>
      <header v-if="!hasCommandHost || chat.phase !== 'connected'" class="room-bar">
        <strong v-if="!hasCommandHost">{{ t('chat.room') }}</strong>
        <small v-if="chat.phase !== 'connected'" role="status">{{ t('chat.' + chat.phase) }}</small>
        <button
          v-if="chat.phase === 'connected'"
          ref="memberToggle"
          data-sidebar-action="chat"
          type="button"
          class="meowv-os-control-glow"
          :aria-expanded="members"
          :aria-controls="members ? membersId : undefined"
          @click="toggleMembers"
        >
          <UiIcon name="layout-sidebar" :size="17" />{{
            t('chat.online', { count: chat.people.length })
          }}
        </button>
        <button
          v-if="['disconnected', 'unavailable', 'stopped'].includes(chat.phase)"
          class="retry meowv-os-control-glow"
          @click="chat.connect"
        >
          {{ t('chat.retry') }}
        </button>
      </header>
      <div class="body">
        <Transition name="sidebar-scrim"
          ><div
            v-if="memberDrawer"
            class="member-scrim"
            aria-hidden="true"
            @pointerdown.prevent
            @click.stop="closeMembers()"
          />
        </Transition>
        <aside
          ref="memberPanel"
          tabindex="-1"
          class="desktop-sidebar"
          :data-sidebar-motion="sidebar.narrow ? 'drawer' : 'inline'"
          :inert="!members || undefined"
          v-if="membersMounted && chat.phase === 'connected'"
          :id="membersId"
          :aria-labelledby="membersTitleId"
          :class="{ 'member-drawer': sidebar.narrow }"
        >
          <strong :id="membersTitleId" class="members-heading"
            >{{ t('chat.members') }} · {{ chat.people.length }}</strong
          >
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
            <span class="truncate">{{ person.nickname }}</span>
            <small v-if="person.id === auth.userId">{{ t('chat.me') }}</small>
            <small v-else-if="duplicateNames.has(person.nickname)"
              >#{{ person.id.slice(-6) }}</small
            >
            <small v-else class="at" aria-hidden="true">@</small>
          </button>
        </aside>
        <main :inert="memberDrawer || undefined">
          <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{
            foreground && announce && arrivals ? t('chat.arrivals', { count: arrivals }) : ''
          }}</span>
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
              <template
                v-for="{ item, grouped, separator, clockTime } in messageRows"
                :key="item.id"
              >
                <div v-if="separator" class="separator">{{ separator }}</div>
                <article
                  :aria-label="author(item)"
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
                    <div v-if="!grouped && item.userId !== auth.userId" class="byline">
                      <b :title="author(item)">{{ author(item) }}</b>
                    </div>
                    <div class="message-content" @contextmenu="showActions">
                      <div class="actions">
                        <button
                          type="button"
                          class="message-id meowv-os-control-glow"
                          @click="copyMessage(item, true)"
                        >
                          <time :datetime="item.createdAt">{{ clockTime }}</time>
                        </button>
                        <template v-if="!item.deleted">
                          <button
                            type="button"
                            class="reply-action meowv-os-control-glow"
                            :aria-label="t('chat.replyTo', { name: author(item) })"
                            :title="t('chat.reply')"
                            @click="reply(item)"
                          >
                            <UiIcon name="message-reply" :size="16" />
                          </button>
                          <button
                            type="button"
                            class="meowv-os-control-glow"
                            :aria-label="t('chat.copy')"
                            :title="t('chat.copy')"
                            @click="copyMessage(item)"
                          >
                            <UiIcon name="copy" :size="16" />
                          </button>
                        </template>
                      </div>
                      <small v-if="item.deleted">{{ t('chat.deleted') }}</small>
                      <div v-else class="bubble" @dblclick="quickReply($event, item)">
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
              </template>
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
  --meowv-os-accent: light-dark(#007765, #63e6cc);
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
  min-height: 34px;
  justify-content: center;
}
small,
time,
.separator {
  font-size: var(--text-caption-size);
  color: var(--text-muted);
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
  padding-block: 12px 6px;
  border-radius: var(--radius-card);
}
.separator {
  text-align: center;
  padding: 12px 0 2px;
  font-variant-numeric: tabular-nums;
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
.self {
  flex-direction: row-reverse;
}
.avatar {
  object-fit: cover;
  flex: none;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: white;
  font-weight: var(--font-weight-semibold);
}
.message {
  display: flex;
  min-width: 0;
  max-width: min(70%, 640px, calc(100% - 102px - 2 * var(--chat-target)));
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
.message-content {
  position: relative;
  max-width: 100%;
}
.actions {
  position: absolute;
  inset-inline-start: 100%;
  top: 0;
  display: flex;
  align-items: center;
  padding: 3px 4px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease;
}
.self .actions {
  inset-inline-start: auto;
  inset-inline-end: 100%;
  flex-direction: row-reverse;
}
.actions button {
  display: grid;
  place-items: center;
  min-width: var(--chat-target);
  height: var(--chat-target);
  color: var(--text-muted);
  border-radius: var(--radius-control-compact);
}
.actions time {
  padding: 0 4px;
  white-space: nowrap;
}
.message-content:is(:hover, :focus-within) .actions {
  opacity: 1;
  pointer-events: auto;
}
@media (prefers-reduced-motion: reduce) {
  .actions {
    transition: none;
  }
}
.message button:focus-visible:not(:disabled) {
  background-color: var(--meowv-os-focus);
  color: var(--text);
}
@media (forced-colors: active) {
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
  max-width: 100%;
  padding: var(--space-2) var(--space-3);
  border-radius: 5px 17px 17px;
  background: light-dark(rgb(255 255 255 / 86%), rgb(255 255 255 / 10%));
  user-select: text;
  overflow-wrap: anywhere;
  line-height: 22px;
  font-size: var(--text-body-size);
}
.self .bubble {
  border-radius: 17px 5px 17px 17px;
  background: light-dark(#bcf3e5, #155d54);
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
  --panel-width: 212px;
  width: var(--panel-width);
  flex: none;
  padding: var(--space-2);
  gap: 0;
}
.members-heading {
  display: flex;
  align-items: center;
  min-height: var(--control-size-compact);
  padding-inline-start: var(--space-2);
  margin-bottom: var(--space-1);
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
  inset: 0 auto 0 0;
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
aside .at {
  opacity: 0;
}
aside button:is(:hover, :focus-visible) .at {
  opacity: 1;
}
@container (max-width: 630px) {
  .body {
    --chat-gutter: var(--space-2);
  }
}
@container (max-width: 460px) {
  .message {
    max-width: calc(100% - 52px - 2 * var(--chat-target));
  }
  .actions {
    flex-wrap: wrap;
    width: calc(8px + 2 * var(--chat-target));
    padding-block: 0;
  }
  .actions .message-id {
    position: absolute;
    bottom: 100%;
    height: 20px;
    background: var(--surface);
    left: 4px;
  }
  .message-content:is(:hover, :focus-within) .actions {
    z-index: 1;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .body {
    transition: opacity 180ms ease-out;
  }
  @starting-style {
    .body {
      opacity: 0;
    }
  }
}
</style>

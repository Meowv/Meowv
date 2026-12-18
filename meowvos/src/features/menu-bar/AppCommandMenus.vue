<script setup lang="ts">
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import {
  WINDOW_COMMAND_SECTIONS,
  type WindowCommandSection,
  type WindowCommandSnapshot,
  type WindowCommandTarget,
} from '@/shared/windows/commands';
import { restorePopupFocus } from '@/shared/windows/popupFocus';
import { useRecentFileMenu } from './recentFileMenu';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

const props = defineProps<{
  name: string;
  target: WindowCommandTarget;
  t: Translate;
  blocked?: boolean;
  dismiss?: boolean;
}>();
const emit = defineEmits<{ opening: []; openChange: [open: boolean] }>();
type Group = WindowCommandSection | 'all';
type OpenMenu = {
  windowId: string;
  group: Group;
  trigger: HTMLButtonElement;
  snapshot: WindowCommandSnapshot;
};
const root = ref<HTMLElement>();
const popup = ref<InstanceType<typeof ContextMenu>>();
const recent = useRecentFileMenu(() => props.target.recentFiles, props.t, true);
const width = ref(0);
const open = shallowRef<OpenMenu>();
const groups = computed(() => {
  const entries = props.target.entries();
  return WINDOW_COMMAND_SECTIONS.filter(
    (section) =>
      entries.some((entry) => entry.section === section) ||
      (section === 'file' && props.target.recentFiles),
  );
});
// 只使用顶栏实际剩余空间；右侧固定控件变多时自动缩为一项，而不是压着系统状态。
const compact = computed(() => width.value < 104 + groups.value.length * 52);
const label = (section: Group) =>
  section === 'all'
    ? props.t('menuBar.appCommands', { name: props.name })
    : props.t('menuBar.commands.' + section);

const visibleEntries = computed<MenuEntry[]>(() => {
  const menu = open.value;
  if (!menu || !menu.snapshot.current()) return [];
  const entries = menu.snapshot.entries();
  const sections = menu.group === 'all' ? groups.value : [menu.group];
  return sections.flatMap((section, index) => {
    const group: MenuEntry[] = entries
      .filter((entry) => entry.section === section)
      .map((entry, i) => ({
        id: entry.id,
        label: entry.label,
        icon: entry.icon,
        checked: entry.checked,
        checkbox: entry.checked !== undefined && !entry.radio,
        disabled: entry.enabled === false,
        divider: index > 0 && i === 0,
      }));
    if (section === 'file' && props.target.recentFiles) {
      const openIndex = group.findIndex(
        ({ id }) => id === 'file.open' || id === 'file.document-open' || id === 'file.books-open',
      );
      group.splice(openIndex === -1 ? group.length : openIndex + 1, 0, {
        ...recent.entry.value,
        divider: index > 0 && group.length === 0,
      });
    }
    return group;
  });
});

function close(restore = false, afterLayout = false) {
  const menu = open.value;
  if (!menu) return;
  open.value = undefined;
  emit('openChange', false);
  if (!restore || !menu.snapshot.current() || props.blocked) return;
  const focus = () => {
    if (!menu.snapshot.current() || open.value || props.blocked) return;
    const trigger = menu.trigger.isConnected ? menu.trigger : root.value?.querySelector('button');
    restorePopupFocus(trigger);
  };
  if (afterLayout) void nextTick(focus);
  else focus();
}

function ignoreRepeatedActivation(event: KeyboardEvent) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

function toggle(group: Group, event: Event) {
  if (
    props.blocked ||
    (event instanceof KeyboardEvent && (event.repeat || event.isComposing)) ||
    !(event.currentTarget instanceof HTMLButtonElement)
  )
    return;
  if (open.value?.group === group) {
    close(true);
    return;
  }
  const snapshot = props.target.open();
  if (!snapshot) return;
  emit('opening');
  open.value = { windowId: props.target.id, group, trigger: event.currentTarget, snapshot };
  if (group === 'file' || group === 'all') void recent.refresh();
  emit('openChange', true);
}

function choose(id: string) {
  const menu = open.value;
  if (!menu) return;
  if (recent.handles(id)) {
    const current = () =>
      open.value === menu && !props.blocked && !props.dismiss && menu.snapshot.current();
    void recent.choose(
      id,
      current,
      (key) => {
        void nextTick(() => {
          if (current()) popup.value?.focusItem(key);
        });
      },
      () => close(true),
    );
    return;
  }
  // 在同步用户激活里执行；正在打开的应用内面板可以接手后续归焦。
  close(true);
  menu.snapshot.run(id, 'menu');
}

watch(
  () => [
    props.target.id,
    props.blocked,
    props.dismiss,
    !open.value || open.value.snapshot.current(),
  ],
  ([id, blocked, dismiss, current]) => {
    if (open.value && (id !== open.value.windowId || blocked || dismiss || !current)) close();
  },
  { flush: 'sync' },
);
watch(compact, () => close(true, true));
watch(
  () => visibleEntries.value.length,
  (count) => {
    if (open.value && !count) close(true);
  },
);

let observer: ResizeObserver | undefined;
onMounted(() => {
  if (!root.value) return;
  width.value = root.value.clientWidth;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(([entry]) => {
      if (entry) width.value = entry.contentRect.width;
    });
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => {
  observer?.disconnect();
  close();
});
</script>

<template>
  <div
    ref="root"
    class="app-command-navigation"
    :aria-label="label('all')"
    role="group"
    @keydown.capture="ignoreRepeatedActivation"
  >
    <template v-if="compact">
      <button
        type="button"
        class="system-status-button app-command-button app-command-compact"
        :data-window-command-menu-trigger="target.id"
        :aria-label="label('all')"
        :title="label('all')"
        aria-haspopup="menu"
        :aria-expanded="open?.group === 'all'"
        @click="toggle('all', $event)"
        @keydown.down.prevent="toggle('all', $event)"
      >
        <UiIcon name="more" :size="16" data-menu-glyph />
      </button>
    </template>
    <template v-else>
      <button
        v-for="group in groups"
        :key="group"
        type="button"
        class="system-status-button app-command-button"
        :data-window-command-menu-trigger="target.id"
        :data-window-command-section="group"
        aria-haspopup="menu"
        :aria-expanded="open?.group === group"
        @click="toggle(group, $event)"
        @keydown.down.prevent="toggle(group, $event)"
      >
        <span data-menu-glyph>{{ label(group) }}</span>
      </button>
    </template>
    <ContextMenu
      v-if="open && visibleEntries.length"
      ref="popup"
      :key="open.group"
      :anchor="open.trigger"
      :restore-focus="false"
      :entries="visibleEntries"
      placement="left-start"
      :draggable="false"
      density="compact"
      :min-width="190"
      :data-window-command-menu="open.windowId"
      :aria-label="label(open.group)"
      @dismiss="(reason) => close(reason !== 'outside')"
      @select="choose"
      @action="choose"
    />
  </div>
</template>

<style scoped>
.app-command-navigation {
  display: flex;
  flex: 1 1 0;
  min-width: 30px;
  align-items: center;
  gap: 10px;
}
.app-command-button {
  padding-inline: 6px;
  font-weight: 500;
  white-space: nowrap;
}
.app-command-compact {
  min-width: 32px;
}
</style>

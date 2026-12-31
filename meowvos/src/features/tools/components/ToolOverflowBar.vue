<script lang="ts">
import { defaultT } from '@/i18n';
import type { UiIconName } from '@/shared/icons';
import type { Action } from '../session/commands';

export interface ToolBarOption {
  /** 与 action[0] 相同的稳定标识，用于菜单选中态。 */
  id: string;
  /** 内联按钮短标签。 */
  label: string;
  /** 收入“更多”菜单时显示的完整名称，默认用 label。 */
  menuLabel?: string;
  icon: UiIconName;
  action: Action;
  /** 内联按钮 aria-pressed 状态。 */
  pressed?: boolean;
  title?: string;
}
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { UiIcon, type UiIconName as IconName } from '@/shared/icons';
import ToolActionMenu from './ToolActionMenu.vue';

const props = defineProps<{
  items: ToolBarOption[];
  activeId?: string;
  moreLabel?: string;
}>();
const moreLabel = computed(() => props.moreLabel ?? defaultT('common.more'));

const root = ref<HTMLElement>();
const moreWrap = ref<HTMLElement>();
const visibleCount = ref(props.items.length);
let observer: ResizeObserver | undefined;
let mutationObserver: MutationObserver | undefined;

const hasOverflow = computed(() => visibleCount.value < props.items.length);
// 当前选中项被收入“更多”时，把按钮显示成该选项并高亮，关闭菜单后也能一眼看出当前模式。
const activeOverflow = computed(() => {
  const hidden = props.items.slice(visibleCount.value);
  if (props.items.some((item) => item.pressed !== undefined))
    return hidden.find((item) => item.pressed);
  return props.activeId ? hidden.find((item) => item.id === props.activeId) : undefined;
});
const overflowActions = computed<Action[]>(() =>
  props.items.slice(visibleCount.value).map((item) => {
    const [id, , run] = item.action;
    return [id, item.label, run, item.action[3]];
  }),
);
const iconMap = computed<Record<string, IconName>>(() =>
  Object.fromEntries(props.items.map((item) => [item.action[0], item.icon])),
);

function run(item: ToolBarOption) {
  if (item.action[3] !== false) void item.action[2]();
}

function outerWidth(el: Element): number {
  const style = getComputedStyle(el);
  return (
    el.getBoundingClientRect().width +
    (parseFloat(style.marginLeft) || 0) +
    (parseFloat(style.marginRight) || 0)
  );
}

function updateVisible(): void {
  const el = root.value;
  const nav = el?.parentElement;
  if (!el || !nav) return;
  const setCount = (next: number) => {
    if (visibleCount.value !== next) visibleCount.value = next;
  };
  // 测试环境或未产生布局时先全部平铺。
  if (nav.clientWidth <= 0) {
    setCount(props.items.length);
    return;
  }
  const navStyle = getComputedStyle(nav);
  const navGap = parseFloat(navStyle.columnGap) || 0;
  const navPad = (parseFloat(navStyle.paddingLeft) || 0) + (parseFloat(navStyle.paddingRight) || 0);
  const siblings = Array.from(nav.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node !== el && getComputedStyle(node).display !== 'none',
  );
  // data-toolbar-spacer 是弹性占位元素，宽度记为 0，但其上下间距仍保留。
  let reserved = navPad + navGap * siblings.length;
  for (const sib of siblings) {
    if (!sib.hasAttribute('data-toolbar-spacer')) reserved += outerWidth(sib);
  }
  const avail = nav.clientWidth - reserved;
  const itemGap = parseFloat(getComputedStyle(el).columnGap) || 0;

  const optionEls = el.querySelectorAll<HTMLElement>('[data-overflow-option]');
  const widths = props.items.map((_, i) => (optionEls[i] ? outerWidth(optionEls[i]) : 0));
  const n = widths.length;
  if (!n) {
    setCount(0);
    return;
  }
  const fullWidth = widths.reduce((sum, w) => sum + w, 0) + itemGap * (n - 1);
  if (fullWidth <= avail + 0.5) {
    setCount(n);
    return;
  }

  const moreBtn = moreWrap.value?.querySelector('button');
  const moreWidth = moreBtn ? outerWidth(moreBtn) : 72;
  const budget = avail - moreWidth - itemGap;
  let used = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const next = used + widths[i]! + (i > 0 ? itemGap : 0);
    if (next > budget) break;
    used = next;
    count = i + 1;
  }
  setCount(count);
}

function observeTargets() {
  if (!observer) return;
  observer.disconnect();
  const el = root.value;
  const nav = el?.parentElement;
  if (!nav) return;
  observer.observe(nav);
  for (const child of Array.from(nav.children)) {
    if (child instanceof HTMLElement && child !== el) observer.observe(child);
  }
}

onMounted(() => {
  updateVisible();
  void nextTick(updateVisible);
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => updateVisible());
    observeTargets();
  }
  if (typeof MutationObserver !== 'undefined' && root.value?.parentElement) {
    mutationObserver = new MutationObserver(() => {
      observeTargets();
      updateVisible();
    });
    mutationObserver.observe(root.value.parentElement, { childList: true });
  }
});

watch(
  () => [
    props.items.map((item) => item.label).join('|'),
    props.items.length,
    activeOverflow.value?.id ?? '',
    visibleCount.value,
  ],
  () => void nextTick(updateVisible),
);

onBeforeUnmount(() => {
  observer?.disconnect();
  mutationObserver?.disconnect();
});
</script>

<template>
  <div ref="root" class="tool-overflow-bar">
    <button
      v-for="(item, index) in items"
      :key="item.id"
      type="button"
      class="tool-overflow-btn"
      :class="{ 'is-overflowed': index >= visibleCount }"
      data-overflow-option
      :aria-pressed="item.pressed"
      :disabled="item.action[3] === false"
      :title="item.title"
      @click="run(item)"
    >
      <UiIcon :name="item.icon" :size="18" />{{ item.label }}
    </button>
    <div ref="moreWrap" class="tool-overflow-more" :class="{ 'is-overflowed': !hasOverflow }">
      <ToolActionMenu
        :label="activeOverflow?.label ?? moreLabel"
        :icon="activeOverflow?.icon"
        :pressed="activeOverflow ? true : undefined"
        :title="
          activeOverflow
            ? `${moreLabel} · ${activeOverflow.title || activeOverflow.menuLabel || activeOverflow.label}`
            : moreLabel
        "
        :items="overflowActions"
        :icons="iconMap"
        :active-id="activeId"
      />
    </div>
  </div>
</template>

<style scoped>
.tool-overflow-bar {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.tool-overflow-btn {
  flex: none;
  white-space: nowrap;
}
.tool-overflow-more {
  display: flex;
  flex: none;
}
/* 溢出项脱离布局但保留自然宽度，供下一次测量直接读取，避免隐藏后宽度丢失。 */
.tool-overflow-bar .is-overflowed {
  position: absolute;
  width: max-content;
  max-width: none;
  visibility: hidden;
  pointer-events: none;
}
@container (max-width: 600px) {
  .tool-overflow-bar {
    gap: 5px;
  }
}
</style>

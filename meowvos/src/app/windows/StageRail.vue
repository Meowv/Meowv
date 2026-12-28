<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import type { StageGeometry, StageSlot } from './stageGeometry';
import type { StageDragPreview } from './useStageDrag';
import type { AppIconName, UiIconName } from '@/shared/icons/types';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  items: readonly {
    id: string;
    title: string;
    count: number;
    icons: readonly (AppIconName | UiIconName)[];
    slot: StageSlot;
  }[];
  geometry: StageGeometry;
  visible: boolean;
  hidden?: boolean;
  disabled: boolean;
  edgeRevealBlocked?: boolean;
  dropping?: string;
  drag?: StageDragPreview;
  t: Translate;
}>();
const emit = defineEmits<{
  reveal: [shown: boolean];
  scroll: [top: number];
  emphasis: [id: string | undefined];
  activate: [id: string, event: MouseEvent];
  grab: [id: string, event: PointerEvent];
  group: [id: string];
  close: [id: string];
}>();
const rail = ref<HTMLElement>();
const dragLayer = ref<HTMLElement>();
const emphasized = ref<string>();
const draggedGroup = computed(() =>
  props.drag?.source.kind === 'group' ? props.drag.source.id : undefined,
);
const shown = computed(() => props.visible && !props.hidden);
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let revealTimer: ReturnType<typeof setTimeout> | undefined;

function emphasize(id?: string): void {
  if (props.drag) return;
  emphasized.value = id;
  emit('emphasis', id);
}

function leaveItem(event: PointerEvent): void {
  if (!(event.currentTarget as HTMLElement).contains(document.activeElement)) emphasize();
}

function reveal(): void {
  clearTimeout(revealTimer);
  clearTimeout(hideTimer);
  emit('reveal', true);
}

function revealFromEdge(event: PointerEvent): void {
  if (props.edgeRevealBlocked) return;
  const covered =
    typeof document.elementsFromPoint === 'function' &&
    document
      .elementsFromPoint(event.clientX, event.clientY)
      .some((node) => node.closest('[data-no-stage]'));
  if (event.pointerType !== 'touch' && !covered) {
    clearTimeout(hideTimer);
    revealTimer = setTimeout(reveal, 100);
  }
}

function leave(): void {
  clearTimeout(revealTimer);
  clearTimeout(hideTimer);
  if (props.drag) return;
  hideTimer = setTimeout(() => {
    if (!rail.value?.contains(document.activeElement)) {
      emphasize();
      emit('reveal', false);
    }
  }, 350);
}

onBeforeUnmount(() => {
  clearTimeout(hideTimer);
  clearTimeout(revealTimer);
});

function onFocusOut(event: FocusEvent): void {
  if (props.drag) return;
  if (!(event.relatedTarget instanceof Node) || !rail.value?.contains(event.relatedTarget)) {
    emphasize();
    emit('reveal', false);
  }
}

watch(
  () => !!props.drag,
  (dragging) => {
    if (dragging) clearTimeout(hideTimer);
    else if (!rail.value?.matches(':hover')) leave();
  },
);

watch(
  () => props.hidden,
  (hidden) => {
    if (!hidden) return;
    clearTimeout(revealTimer);
    clearTimeout(hideTimer);
    emphasized.value = undefined;
    emit('emphasis', undefined);
    emit('reveal', false);
  },
);

function revealByKeyboard(): void {
  reveal();
  void nextTick(() =>
    rail.value?.querySelector('[data-stage-group]')?.scrollIntoView?.({ block: 'nearest' }),
  );
  void nextTick(() =>
    rail.value
      ?.querySelector<HTMLButtonElement>('[data-stage-group]')
      ?.focus({ preventScroll: true }),
  );
}

watch(
  () => props.items[0]?.id,
  () => {
    if (!rail.value) return;
    rail.value.scrollTop = 0;
    emphasize();
    emit('scroll', 0);
  },
);
</script>

<template>
  <div
    v-if="items.length"
    class="pointer-events-none absolute inset-0"
    :inert="disabled ? true : undefined"
  >
    <button
      v-if="!hidden"
      type="button"
      :tabindex="shown ? -1 : 0"
      :aria-hidden="shown ? true : undefined"
      data-stage-reveal
      :aria-label="t('stage.reveal')"
      class="pointer-events-auto absolute left-0 w-2 touch-manipulation bg-transparent"
      :style="{ top: `${geometry.rail.y}px`, height: `${geometry.rail.height}px` }"
      @pointerenter="revealFromEdge"
      @click="revealByKeyboard"
      @pointerleave="leave"
    />
    <!-- 空白处让桌面接收点击，拖动窗口时整列仍可接收拆组放置。 -->
    <nav
      ref="rail"
      :aria-label="t('stage.recent')"
      :aria-hidden="!shown ? true : undefined"
      :inert="!shown ? true : undefined"
      data-stage-rail
      class="stage-rail absolute overflow-x-hidden overflow-y-auto overscroll-contain"
      :class="{ 'pointer-events-auto': shown && drag?.source.kind === 'window' }"
      :style="{
        left: `${geometry.rail.x}px`,
        top: `${geometry.rail.y}px`,
        width: `${geometry.rail.width}px`,
        height: `${geometry.rail.height}px`,
        opacity: shown ? 1 : 0,
        transform: shown ? 'none' : 'translateX(calc(-100% - 30px))',
      }"
      @pointerenter="reveal"
      @pointerleave="leave"
      @focusin="reveal"
      @focusout="onFocusOut"
      @scroll.passive="emit('scroll', ($event.currentTarget as HTMLElement).scrollTop)"
    >
      <div
        v-for="item in items"
        :key="item.id"
        class="stage-item absolute left-0 w-full"
        :class="{ 'is-emphasized': emphasized === item.id, 'pointer-events-auto': shown }"
        :style="{
          top: `${item.slot.rowTop - geometry.rail.y + (rail?.scrollTop ?? 0)}px`,
          height: `${item.slot.rowHeight}px`,
        }"
        @pointerenter="(event) => event.pointerType !== 'touch' && emphasize(item.id)"
        @pointerleave="leaveItem"
        @focusin="emphasize(item.id)"
      >
        <button
          type="button"
          :data-stage-group="item.id"
          :data-stage-count="item.count"
          :aria-label="
            t(item.count > 1 ? 'stage.activateGroup' : 'stage.activateWindow', {
              title: item.title,
            })
          "
          aria-keyshortcuts="Shift+Enter"
          class="stage-target absolute touch-pan-y rounded-xl"
          :class="{ 'stage-drop-target': dropping === item.id }"
          :style="{
            left: '22px',
            top: '8px',
            width: `${item.slot.width + 10}px`,
            height: `${item.slot.height + 12}px`,
          }"
          @pointerdown="emit('grab', item.id, $event)"
          @click="emit('activate', item.id, $event)"
          @keydown.shift.enter.prevent="emit('group', item.id)"
        />
        <!-- Keep drop targets in place while decorations move beyond the scroll clip. -->
        <Teleport :to="dragLayer ?? 'body'" :disabled="draggedGroup !== item.id">
          <div
            class="stage-decoration pointer-events-none absolute inset-0"
            :class="{ 'is-emphasized': emphasized === item.id }"
            :inert="draggedGroup === item.id ? true : undefined"
            :style="
              draggedGroup === item.id && drag
                ? {
                    left: `${geometry.rail.x}px`,
                    top: `${item.slot.rowTop}px`,
                    width: `${geometry.rail.width}px`,
                    height: `${item.slot.rowHeight}px`,
                    transform: `translate3d(${drag.dx}px, ${drag.dy}px, 0)`,
                  }
                : undefined
            "
          >
            <div
              aria-hidden="true"
              class="stage-app-badge pointer-events-none absolute left-0 flex items-center"
              :style="{ top: `${item.slot.height - 4}px` }"
            >
              <span
                v-for="(icon, index) in item.icons.slice(0, 3)"
                :key="index"
                class="stage-app-icon grid place-items-center"
                :class="{ '-ml-3': index > 0 }"
                ><AppIcon :icon="icon"
              /></span>
            </div>
            <span
              aria-hidden="true"
              class="stage-name pointer-events-none absolute left-12 max-w-[calc(100%_-_3rem)] truncate rounded-lg bg-[var(--meowv-os-raised)] px-2 py-1 text-(length:--text-caption-size) font-medium text-[var(--text)]"
              :style="{ top: `${item.slot.height + 18}px` }"
              >{{ item.title }}</span
            >
            <button
              type="button"
              class="stage-close absolute top-0 left-2 grid size-7 place-items-center rounded-full bg-[var(--meowv-os-raised)] text-[var(--text)] shadow-md"
              :aria-label="
                t(item.count > 1 ? 'stage.closeGroup' : 'stage.closeWindow', { title: item.title })
              "
              :data-stage-close="item.id"
              @click.stop="emit('close', item.id)"
              @pointerdown.stop
            >
              <UiIcon name="close" :size="16" />
            </button>
          </div>
        </Teleport>
      </div>
    </nav>
    <div ref="dragLayer" class="pointer-events-none absolute inset-0" />
  </div>
</template>

<style scoped>
.stage-rail {
  scrollbar-width: none;
  transition:
    transform 310ms cubic-bezier(0.2, 0.75, 0.24, 1),
    opacity 220ms ease;
}
.stage-target {
  background: transparent;
  transition: background 140ms ease;
}
.stage-target.stage-drop-target {
  background: var(--meowv-os-selected);
  outline: 1px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
.stage-app-icon {
  --app-icon-size: 34px;
  height: 36px;
}
.stage-close,
.stage-name {
  opacity: 0;
  transition: opacity 130ms ease;
}
.stage-close {
  pointer-events: none;
}
.is-emphasized .stage-close,
.is-emphasized .stage-name {
  opacity: 1;
}
.is-emphasized .stage-close {
  pointer-events: auto;
}
@media (hover: none) {
  .stage-close {
    opacity: 1;
    pointer-events: auto;
  }
}
@media (max-width: 639px) {
  .stage-app-icon {
    --app-icon-size: 22px;
    height: 24px;
  }
  .stage-close {
    width: 20px;
    height: 20px;
    left: 14px;
  }
  .stage-name {
    left: 24px;
    font-size: 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .stage-rail,
  .stage-target,
  .stage-close,
  .stage-name {
    transition: none;
  }
}
</style>

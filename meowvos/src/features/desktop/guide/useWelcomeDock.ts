import { onScopeDispose, watch, type Ref } from 'vue';
import {
  dockExpansionAt,
  dockWeight,
  followMotion,
  motionPresets,
} from '@/app/windows/motionPresets';
import { usePreferencesStore } from '@/features/preferences';

export function useWelcomeDock(tray: Ref<HTMLElement | undefined>) {
  const settings = usePreferencesStore();
  const hover = window.matchMedia?.(
    '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
  );
  let frame = 0;
  let last = 0;
  let pointer: { x: number; y: number } | undefined;
  let offsets: { x: number; extra: number }[] = [];

  function clear() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    offsets = [];
    pointer = undefined;
    for (const button of tray.value?.querySelectorAll('button') ?? []) {
      button.style.removeProperty('--shift');
      button.style.removeProperty('--growth');
      button.style.removeProperty('--zoom');
    }
  }

  // 只读取未变换的按钮位置。放大用 transform，不改变 flex 换行和下一帧的命中位置。
  function animate(now: number) {
    frame = 0;
    const root = tray.value;
    if (!root) return;
    const dt = last ? Math.min(48, now - last) : 16;
    const bounds = root.getBoundingClientRect();
    const buttons = Array.from(root.querySelectorAll('button'));
    const rects = buttons.map((b) => ({
      left: b.offsetLeft,
      top: b.offsetTop,
      size: b.offsetWidth,
    }));
    const point = pointer;
    const row =
      point &&
      rects.find((r) => point.y >= bounds.top + r.top && point.y <= bounds.top + r.top + r.size);
    const slots = rects.filter((r) => r.top === row?.top);
    const width = row ? slots.at(-1)!.left + row.size - slots[0]!.left : 0;
    const centers = slots.map((r) => r.left + r.size / 2 - bounds.width / 2);
    const x = point ? point.x - bounds.left - bounds.width / 2 : 0;
    const size = row ? row.size - 8 : 0;
    const radius =
      (centers[1] !== undefined ? centers[1] - centers[0]! : width) * motionPresets.dock.radius;
    const growth = centers.map(
      (c) => size * (settings.dock.dockMagnification - 1) * dockWeight(x - c, radius),
    );
    const total = growth.reduce((a, b) => a + b, 0);
    const room = Math.max(
      0,
      2 *
        Math.min(
          bounds.left + bounds.width / 2,
          window.innerWidth - bounds.left - bounds.width / 2,
        ) -
        width -
        24,
    );
    const extras = growth.map((v) => (total > room ? (v * room) / total : v));
    const edge = Math.max(0, (room - total) / 2);
    const shift = Math.max(-edge, Math.min(edge, -dockExpansionAt(centers, extras, width, x)));
    let moving = false;
    buttons.forEach((button, i) => {
      const r = rects[i]!;
      const index = slots.indexOf(r);
      const active = index >= 0;
      const target = active ? shift + dockExpansionAt(centers, extras, width, centers[index]!) : 0;
      const extra = extras[index] ?? 0;
      const previous = offsets[i] ?? { x: 0, extra: 0 };
      function approach(value: number, end: number) {
        const next = followMotion(
          value,
          end,
          dt,
          active ? motionPresets.dock.follow : motionPresets.dock.release,
        );
        if (Math.abs(next - end) < 0.1) return end;
        moving = true;
        return next;
      }
      const next = { x: approach(previous.x, target), extra: approach(previous.extra, extra) };
      offsets[i] = next;
      if (previous.x === next.x && previous.extra === next.extra) return;
      button.style.setProperty('--shift', next.x + 'px');
      button.style.setProperty('--growth', next.extra + 'px');
      button.style.setProperty('--zoom', String(1 + next.extra / Math.max(1, r.size - 8)));
    });
    last = moving ? now : 0;
    if (moving) frame = requestAnimationFrame(animate);
  }
  function move(event: PointerEvent) {
    if (
      !hover?.matches ||
      event.pointerType !== 'mouse' ||
      event.buttons ||
      settings.dock.dockMagnification === 1
    )
      return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(animate);
  }
  function leave() {
    if (!pointer) return;
    pointer = undefined;
    if (!frame) frame = requestAnimationFrame(animate);
  }
  watch([tray, () => settings.dock.dockMagnification], clear);
  hover?.addEventListener?.('change', clear);
  window.addEventListener('resize', clear);
  onScopeDispose(() => {
    hover?.removeEventListener?.('change', clear);
    window.removeEventListener('resize', clear);
    clear();
  });
  return { move, leave };
}

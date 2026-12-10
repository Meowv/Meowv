import { computed, ref, watch } from 'vue';
import type { useWindowsStore, WindowInstance } from './windows';

type Windows = ReturnType<typeof useWindowsStore>;

export interface StageGroup {
  id: string;
  windows: WindowInstance[];
  leader: WindowInstance;
}

function keyOf(window: WindowInstance): string {
  return window.stageKey ?? window.id;
}

export function useStageManager(windows: Windows) {
  const assignments = ref(new Map<string, string>());
  const desktopShown = ref(false);
  let groupSequence = 0;

  function canManage(window: WindowInstance): boolean {
    if (window.placement.stageManaged === false) return false;
    // A true-fullscreen window leaves the stage while it covers the desktop.
    if (window.placement.maximizeToFullscreen && window.fullscreen) return false;
    return !window.modal || window.stageManaged === true;
  }

  function groupId(window: WindowInstance): string {
    const key = keyOf(window);
    return assignments.value.get(key) ?? `window:${key}`;
  }

  const groups = computed<StageGroup[]>(() => {
    if (!windows.stageMode) return [];
    const byId = new Map<string, StageGroup>();
    // Keep the tiling order stable while following real z-order for the leader and recents.
    for (const window of windows.instances.filter((item) => canManage(item) && !item.minimized)) {
      const id = groupId(window);
      const existing = byId.get(id);
      if (existing) {
        existing.windows.push(window);
        if (window.z > existing.leader.z) existing.leader = window;
      } else {
        byId.set(id, { id, windows: [window], leader: window });
      }
    }
    return [...byId.values()].sort((a, b) => b.leader.z - a.leader.z);
  });

  const activeGroup = computed(() => (desktopShown.value ? undefined : groups.value[0]));
  const recentGroups = computed(() =>
    groups.value.filter((group) => group.id !== activeGroup.value?.id),
  );

  function activate(): void {
    desktopShown.value = false;
  }

  function merge(source: readonly WindowInstance[], target: StageGroup): void {
    const joining = source.filter((window) => canManage(window) && groupId(window) !== target.id);
    if (!joining.length) return;
    const id = target.id.startsWith('group:') ? target.id : `group:${++groupSequence}`;
    // Include minimized members of the destination so they return to the same group from the Dock.
    for (const window of windows.instances) {
      if (canManage(window) && groupId(window) === target.id)
        assignments.value.set(keyOf(window), id);
    }
    for (const window of joining) assignments.value.set(keyOf(window), id);
  }

  function separate(window: WindowInstance): WindowInstance | undefined {
    if (window.stageLocked) return undefined;
    const group = groups.value.find((entry) => entry.id === groupId(window));
    const remaining = group?.windows.filter((member) => member.id !== window.id);
    if (!remaining?.length) return undefined;
    assignments.value.delete(keyOf(window));
    return [...remaining].sort((a, b) => b.z - a.z)[0];
  }

  function members(group: StageGroup): WindowInstance[] {
    return windows.instances.filter((window) => canManage(window) && groupId(window) === group.id);
  }

  watch(
    () => windows.instances.filter(canManage).map(keyOf),
    (keys) => {
      const alive = new Set(keys);
      for (const key of assignments.value.keys()) {
        if (!alive.has(key)) assignments.value.delete(key);
      }
    },
  );
  watch(() => windows.stageMode, activate);

  return {
    canManage,
    desktopShown,
    groups,
    activeGroup,
    recentGroups,
    activate,
    merge,
    separate,
    members,
  };
}

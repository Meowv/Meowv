import { shallowRef } from 'vue';
export function historyOf<T>(initial: T, notify: (dirty: boolean) => void) {
  const state = shallowRef<T>(initial),
    past = shallowRef<T[]>([]),
    future = shallowRef<T[]>([]);
  function replace(next: T) {
    state.value = next;
    notify(next !== initial);
  }
  function commit(next: T) {
    past.value = [...past.value.slice(-39), state.value];
    future.value = [];
    replace(next);
  }
  function undo() {
    if (!past.value.length) return;
    future.value = [...future.value, state.value];
    replace(past.value.at(-1)!);
    past.value = past.value.slice(0, -1);
  }
  function redo() {
    if (!future.value.length) return;
    past.value = [...past.value, state.value];
    replace(future.value.at(-1)!);
    future.value = future.value.slice(0, -1);
  }
  return { state, past, future, commit, undo, redo };
}

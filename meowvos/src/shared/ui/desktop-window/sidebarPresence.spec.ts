import { flushPromises } from '@vue/test-utils';
import { effectScope, nextTick, ref, shallowRef } from 'vue';
import { expect, it, vi } from 'vitest';
import { useSidebarPresence } from './sidebarPresence';

function setup() {
  const open = ref(true);
  const element = document.createElement('aside');
  Object.defineProperty(element, 'getClientRects', { value: () => [new DOMRect()] });
  const animations = vi.fn();
  element.getAnimations = animations;
  const scope = effectScope();
  const mounted = scope.run(() => useSidebarPresence(open, shallowRef(element)))!;
  return { open, mounted, animations, scope };
}

it('keeps the same panel through a reversal and ignores the stale leave completion', async () => {
  const { open, mounted, animations, scope } = setup();
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  animations.mockReturnValue([{ transitionProperty: 'clip-path', finished }]);
  open.value = false;
  await flushPromises();
  expect(mounted.value).toBe(true);
  expect(animations).toHaveBeenCalledOnce();
  open.value = true;
  await nextTick();
  finish();
  await flushPromises();
  expect(mounted.value).toBe(true);
  open.value = false;
  await flushPromises();
  expect(mounted.value).toBe(false);
  scope.stop();
});

it('removes a closed panel without waiting for unrelated looping animations', async () => {
  const { open, mounted, animations, scope } = setup();
  animations.mockReturnValue([{ animationName: 'pulse', finished: new Promise(() => {}) }]);
  open.value = false;
  await flushPromises();
  expect(mounted.value).toBe(false);
  open.value = true;
  await nextTick();
  expect(mounted.value).toBe(true);
  scope.stop();
});

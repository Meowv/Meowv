import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, ref } from 'vue';
import { expect, it } from 'vitest';
import { useRemoteData } from './useRemoteData';

it('aborts on dependency changes or unmount and ignores a superseded response', async () => {
  const dependency = ref('old');
  const requests: { signal: AbortSignal; resolve: (value: string) => void }[] = [];
  const wrapper = mount(
    defineComponent({
      setup() {
        const { state } = useRemoteData(
          (signal) => new Promise<string>((resolve) => requests.push({ signal, resolve })),
          () => [dependency.value],
        );
        return () => (state.value.status === 'ready' ? state.value.data : state.value.status);
      },
    }),
  );
  expect(wrapper.text()).toBe('loading');
  dependency.value = 'new';
  await flushPromises();
  expect(requests[0]?.signal.aborted).toBe(true);
  requests[1]?.resolve('new');
  requests[0]?.resolve('old');
  await flushPromises();
  expect(wrapper.text()).toBe('new');
  wrapper.unmount();
  expect(requests[1]?.signal.aborted).toBe(true);
});

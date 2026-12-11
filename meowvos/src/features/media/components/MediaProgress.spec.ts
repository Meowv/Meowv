import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import MediaProgress from './MediaProgress.vue';
const props = {
  itemId: 'music:a',
  positionMs: 1000,
  durationMs: 100000,
  seekable: true,
  t: defaultT,
};
describe('progress interactions', () => {
  it('keeps a local draft and seeks only on commit', async () => {
    const wrapper = mount(MediaProgress, { props });
    const range = wrapper.get('input');
    await range.trigger('pointerdown');
    range.element.value = '40000';
    await range.trigger('input');
    await wrapper.setProps({ positionMs: 2000 });
    expect(range.element.value).toBe('40000');
    expect(wrapper.emitted('seek')).toBeUndefined();
    await range.trigger('change');
    expect(wrapper.emitted('seek')).toEqual([[40000]]);
    wrapper.unmount();
  });
  it('does not seek another item after source changes mid-drag', async () => {
    const wrapper = mount(MediaProgress, { props });
    const range = wrapper.get('input');
    await range.trigger('pointerdown');
    range.element.value = '50000';
    await range.trigger('input');
    await wrapper.setProps({ itemId: 'music:b', positionMs: 5000 });
    await range.trigger('input');
    await range.trigger('change');
    expect(wrapper.emitted('seek')).toBeUndefined();
    await range.trigger('keydown', { key: 'ArrowRight' });
    range.element.value = '6000';
    await range.trigger('input');
    await range.trigger('change');
    expect(wrapper.emitted('seek')).toEqual([[6000]]);
    wrapper.unmount();
  });
  it('cancels pointer drafts and disables invalid duration', async () => {
    const wrapper = mount(MediaProgress, { props });
    const range = wrapper.get('input');
    await range.trigger('pointerdown');
    range.element.value = '50000';
    await range.trigger('input');
    await range.trigger('pointercancel');
    await range.trigger('change');
    expect(wrapper.emitted('seek')).toBeUndefined();
    await wrapper.setProps({ durationMs: Infinity });
    expect(range.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
});

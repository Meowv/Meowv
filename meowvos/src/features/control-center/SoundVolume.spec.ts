import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { useMediaStore } from '@/features/media';
import { defaultT } from '@/i18n';
import SoundVolume from './SoundVolume.vue';

describe('sound volume control', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('controls media volume and reflects muted state', async () => {
    const media = useMediaStore();
    const wrapper = mount(SoundVolume, { props: { t: defaultT } });
    const range = wrapper.get('input');
    expect((range.element as HTMLInputElement).value).toBe('100');

    range.element.value = '40';
    await range.trigger('input');
    expect(media.volume).toBeCloseTo(0.4);

    media.setMuted(true);
    await wrapper.vm.$nextTick();
    expect((range.element as HTMLInputElement).value).toBe('0');

    range.element.value = '35';
    await range.trigger('change');
    expect(media.volume).toBeCloseTo(0.35);
    expect(media.muted).toBe(false);
    wrapper.unmount();
  });

  it('ignores edits while previewing', async () => {
    const media = useMediaStore();
    const wrapper = mount(SoundVolume, { props: { t: defaultT, preview: true } });
    const range = wrapper.get('input');
    expect(range.attributes('disabled')).toBeDefined();
    range.element.value = '10';
    await range.trigger('input');
    expect(media.volume).toBe(1);
    wrapper.unmount();
  });
});

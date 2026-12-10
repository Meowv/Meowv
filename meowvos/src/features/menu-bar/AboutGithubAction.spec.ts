import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { usePreferencesStore } from '@/features/preferences';
import AboutGithubAction from './AboutGithubAction.vue';

const url = 'https://github.com/Meowv/meowv.com';

function mountAction() {
  return mount(AboutGithubAction, {
    props: { label: 'GitHub', url },
    global: { plugins: [createPinia()] },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('renders the repository entry with an accessible label', () => {
  const wrapper = mountAction();
  const link = wrapper.get('a');

  expect(link.attributes('href')).toBe(url);
  expect(link.attributes('aria-label')).toBe('GitHub');
  expect(link.attributes('title')).toBe('GitHub');
  expect(link.attributes('target')).toBe('_blank');
  expect(link.attributes('rel')).toBe('noopener noreferrer');
  wrapper.unmount();
});

it('follows the system link-open mode', async () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const settings = usePreferencesStore();
  settings.linkOpenMode = 'same-tab';

  const wrapper = mount(AboutGithubAction, {
    props: { label: 'GitHub', url },
    global: { plugins: [pinia] },
  });

  expect(wrapper.get('a').attributes('target')).toBeUndefined();
  wrapper.unmount();
});

it('opens the repository with the system link behaviour', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const wrapper = mountAction();

  await wrapper.get('a').trigger('click');

  expect(open).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
  wrapper.unmount();
});

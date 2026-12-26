import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import DesktopLinkDialog from './DesktopLinkDialog.vue';

it('reports a duplicate link in a single global toast and clears it when the URL changes', async () => {
  const dialog = mount(DesktopLinkDialog, {
    props: { t: defaultT, duplicate: null, faviconBaseUrl: '' },
    global: { plugins: [createPinia()] },
  });
  try {
    const url = dialog.get('#item-url');
    await url.setValue('https://github.com');
    await dialog.setProps({
      duplicate: { id: 'github', type: 'link', title: 'GitHub', url: 'https://github.com' },
    });

    const message = defaultT('desktop.duplicate', { title: 'GitHub' });
    expect(dialog.get('#item-url-error').text()).toBe(message);
    expect(url.attributes('aria-describedby')).toBe('item-url-error');
    expect(url.attributes('aria-invalid')).toBe('true');
    expect(toastItems.value.map(({ message }) => message)).toEqual([message]);

    await url.trigger('keydown', { key: 'Enter' });
    expect(toastItems.value).toHaveLength(1);
    expect(dialog.emitted('submit')).toBeUndefined();

    await url.setValue('https://example.test');
    expect(dialog.emitted('clearError')).toBeTruthy();
    expect(toastItems.value).toHaveLength(0);
  } finally {
    dialog.unmount();
    clearToasts();
  }
});

it('提交入口只在标题栏打勾按钮，不再显示底部添加按钮', async () => {
  const dialog = mount(DesktopLinkDialog, {
    props: { t: defaultT, duplicate: null, faviconBaseUrl: '' },
    global: { plugins: [createPinia()] },
  });
  try {
    await dialog.get('#item-url').setValue('https://example.test');
    expect(dialog.find('.meowv-os-primary-button').exists()).toBe(false);
    const confirm = dialog.get('[data-meowv-os-modal-confirm]');
    expect(confirm.attributes('disabled')).toBeUndefined();
    await confirm.trigger('click');
    expect(dialog.emitted('submit')?.[0]?.[0]).toMatchObject({ url: 'https://example.test' });
  } finally {
    dialog.unmount();
    clearToasts();
  }
});

it('默认图标预览使用当前主题色', async () => {
  document.documentElement.style.setProperty('--accent', 'rgb(18, 52, 86)');
  const dialog = mount(DesktopLinkDialog, {
    props: { t: defaultT, duplicate: null, faviconBaseUrl: '' },
    global: { plugins: [createPinia()] },
  });
  try {
    await flushPromises();
    const letter = dialog.get('.site-icon__letter').element as HTMLElement;
    expect(letter.style.backgroundColor).toBe('rgb(18, 52, 86)');
  } finally {
    dialog.unmount();
    document.documentElement.style.removeProperty('--accent');
  }
});

import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import DesktopLinkDialog from './DesktopLinkDialog.vue';

it('网址失焦时不报错，提交时只显示全局提示，继续输入后清除', async () => {
  const dialog = mount(DesktopLinkDialog, {
    props: { t: defaultT, duplicate: null, faviconBaseUrl: '' },
    global: { plugins: [createPinia()] },
  });
  try {
    const url = dialog.get('#item-url');
    const title = dialog.get<HTMLInputElement>('#item-title');
    const message = defaultT('desktop.urlInvalid');
    for (const value of ['', '1']) {
      await url.setValue(value);
      await url.trigger('blur');
      expect(title.element.value).toBe('');
      expect(url.attributes('aria-invalid')).toBe('false');
      expect(toastItems.value).toHaveLength(0);
      if (value) await url.trigger('keydown', { key: 'Enter' });
      else await dialog.get('[data-meowv-os-modal-confirm]').trigger('click');
      expect(dialog.emitted('submit')).toBeUndefined();
      expect(dialog.text()).not.toContain(message);
      expect(toastItems.value.map((item) => item.message)).toEqual([message]);
    }
    await url.setValue('1.1.1.1');
    expect(toastItems.value).toHaveLength(0);
    expect(title.element.value).toBe('1.1.1.1');
  } finally {
    dialog.unmount();
    clearToasts();
  }
});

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
    expect(dialog.text()).not.toContain(message);
    expect(url.attributes('aria-describedby')).toBeUndefined();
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

it('空白预览使用主题色和添加链接图标，填写名称后显示首字母', async () => {
  document.documentElement.style.setProperty('--accent', 'rgb(18, 52, 86)');
  const dialog = mount(DesktopLinkDialog, {
    props: { t: defaultT, duplicate: null, faviconBaseUrl: '' },
    global: { plugins: [createPinia()] },
  });
  try {
    await flushPromises();
    const glyph = dialog.get('.tabler-icon-link-plus');
    expect(glyph.element.parentElement?.style.backgroundColor).toBe('rgb(18, 52, 86)');
    expect(dialog.find('.site-icon__letter').exists()).toBe(false);
    await dialog.get('#item-title').setValue('Example');
    expect(dialog.find('.tabler-icon-link-plus').exists()).toBe(false);
    expect(dialog.get('.site-icon__letter').text()).toBe('E');
  } finally {
    dialog.unmount();
    document.documentElement.style.removeProperty('--accent');
  }
});

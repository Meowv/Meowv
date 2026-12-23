import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import FileCenterDialog from './FileCenterDialog.vue';

const global = { stubs: { MeowvOSModal: { template: '<div><slot /></div>' } } };

it('retains the separate version conflict confirmation', async () => {
  const finish = vi.fn();
  const mounted = mount(FileCenterDialog, {
    global,
    props: { t: defaultT, state: { kind: 'conflict', name: '原文件.md', finish } },
  });
  try {
    await mounted.get('button.meowv-os-primary-button').trigger('click');
    expect(finish).toHaveBeenCalledWith('saveAs');
  } finally {
    mounted.unmount();
  }
});

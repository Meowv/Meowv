import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import FileCenterDialog from './FileCenterDialog.vue';

it('distinguishes recent loading, empty and filtered-out states without hiding the picker', async () => {
  const recent = { kind: 'recent', rows: [], loading: true } as const;
  const dialog = mount(FileCenterDialog, {
    props: { t: defaultT, state: { ...recent, rows: [] } },
    global: { stubs: { MeowvOSModal: { template: '<div><slot /></div>' } } },
  });
  expect(dialog.get('[role=status]').text()).toBe(defaultT('common.loading'));
  await dialog.setProps({ state: { kind: 'recent', rows: [], loading: false } });
  expect(dialog.get('[role=status]').text()).toBe(defaultT('files.empty'));

  await dialog.setProps({
    state: {
      kind: 'recent',
      loading: false,
      rows: [
        {
          id: 'book',
          appId: 'markdown',
          source: 'recent',
          name: 'local.md',
          type: 'text/markdown',
          lastOpenedAt: 1,
          lastModified: 1,
          size: 100,
        },
      ],
    },
  });
  await dialog.get('input[type=search]').setValue('missing');
  expect(dialog.get('[role=status]').text()).toBe(defaultT('files.noMatch'));
  await dialog.get('.meowv-os-primary-button').trigger('click');
  expect(dialog.emitted('pick')).toHaveLength(1);
  dialog.unmount();
});

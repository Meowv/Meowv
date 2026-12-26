import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { defaultT } from '@/i18n';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { useAuthStore } from '../stores/auth';
import AuthModal from './AuthModal.vue';
import AuthTitleAction from './AuthTitleAction.vue';
import { authTitleAction } from './authTitleAction';

let wrapper: VueWrapper | undefined;
let auth: ReturnType<typeof useAuthStore>;

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  auth = useAuthStore();
  vi.spyOn(auth, 'requestCode').mockResolvedValue({
    challengeId: 'challenge-1',
    expiresIn: 300,
    resendAfter: 60,
  });
  vi.spyOn(auth, 'signIn').mockResolvedValue(false);
});

afterEach(() => {
  wrapper?.unmount();
  clearToasts();
  wrapper = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function open() {
  wrapper = mount(AuthModal, { attachTo: document.body, props: { t: defaultT } });
  await wrapper.get('input[type="email"]').setValue('person@example.test');
  authTitleAction().submit();
  await flushPromises();
  return wrapper;
}

function fields() {
  return wrapper!.findAll<HTMLInputElement>('.auth-code-input');
}

function values() {
  return fields().map((field) => field.element.value);
}

async function paste(index: number, text: string) {
  await fields()[index]!.trigger('paste', { clipboardData: { getData: () => text } });
  await flushPromises();
}

it('shows only the email input and submits from the title bar confirm button', async () => {
  wrapper = mount(AuthModal, { attachTo: document.body, props: { t: defaultT } });
  const email = wrapper.get('input[type="email"]');
  expect(email.attributes('aria-describedby')).toBeUndefined();
  expect(wrapper.find('#auth-email-hint').exists()).toBe(false);
  expect(wrapper.find('button').exists()).toBe(false);
  expect(wrapper.get('label').text()).toBe('邮箱');
  const action = authTitleAction();
  expect(action.label).toBe('发送验证码');
  expect(action.canSubmit).toBe(true);
  expect(action.busy).toBe(false);
  expect(auth.requestCode).not.toHaveBeenCalled();
  expect(auth.signIn).not.toHaveBeenCalled();
  expect(wrapper.find('[role="timer"]').exists()).toBe(false);
});

it('validates the email and shows progress from the title bar confirm button', async () => {
  wrapper = mount(AuthModal, { attachTo: document.body, props: { t: defaultT } });
  const title = mount(AuthTitleAction, { attachTo: document.body, props: { t: defaultT } });
  try {
    const button = title.get<HTMLButtonElement>('[data-auth-submit]');
    expect(button.attributes('aria-label')).toBe('发送验证码');
    expect(button.element.disabled).toBe(false);

    await button.trigger('click');
    await flushPromises();
    expect(auth.requestCode).not.toHaveBeenCalled();
    expect(toastItems.value[0]?.message).toBe('请输入有效的邮箱地址。');
    expect(document.activeElement).toBe(wrapper.get('input[type="email"]').element);

    await wrapper.get('input[type="email"]').setValue('person@example.test');
    auth.busy = true;
    await nextTick();
    expect(title.get<HTMLButtonElement>('[data-auth-submit]').element.disabled).toBe(true);
    expect(title.find('span[aria-hidden="true"]').exists()).toBe(true);
    auth.busy = false;
    await nextTick();
    expect(title.find('span[aria-hidden="true"]').exists()).toBe(false);

    await button.trigger('click');
    await flushPromises();
    expect(auth.requestCode).toHaveBeenCalledWith('person@example.test');
    expect(button.attributes('aria-label')).toBe('验证并登录');
    expect(button.element.disabled).toBe(true);
  } finally {
    title.unmount();
  }
});

it('uses server expiry independently of the resend deadline and renews it on resend', async () => {
  vi.mocked(auth.requestCode)
    .mockResolvedValueOnce({ challengeId: 'one', expiresIn: 297, resendAfter: 57 })
    .mockResolvedValueOnce({ challengeId: 'two', expiresIn: 298, resendAfter: 58 });
  await open();
  const timer = () => wrapper!.get('[role="timer"]').text();
  expect(wrapper!.find('#auth-email-hint').exists()).toBe(false);
  expect(timer()).toContain('4:57');
  await vi.advanceTimersByTimeAsync(57_000);
  expect(timer()).toContain('4:00');
  await wrapper!.get('.auth-resend').trigger('click');
  await flushPromises();
  expect(timer()).toContain('4:58');
  expect(wrapper!.get('.auth-resend').text()).toContain('58 秒');
});

it('shows six labelled fields, focuses the first and removes both former action buttons', async () => {
  await open();
  expect(auth.requestCode).toHaveBeenCalledWith('person@example.test');
  expect(fields()).toHaveLength(6);
  expect(document.activeElement).toBe(fields()[0]!.element);
  expect(fields()[0]!.attributes('autocomplete')).toBe('one-time-code');
  expect(fields().map((field) => field.attributes('aria-label'))).toEqual(
    Array.from({ length: 6 }, (_, index) => `验证码，第 ${index + 1} 位`),
  );
  expect(wrapper!.find('button[type="submit"]').exists()).toBe(false);
  expect(wrapper!.findAll('button')).toHaveLength(2);
  expect(wrapper!.get('.auth-edit-email').text()).toBe('修改邮箱');
  expect(wrapper!.text()).not.toContain('更换邮箱');
  expect(wrapper!.text()).not.toContain('邮箱验证码');
  expect(wrapper!.text()).toContain('输入 6 位数字后自动登录');
  expect(wrapper!.text()).toContain('60 秒后重新发送');
});

it('advances and selects each field, preserves leading zeroes and submits only once when complete', async () => {
  await open();
  let finish!: (value: boolean) => void;
  vi.mocked(auth.signIn).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  for (let index = 0; index < 5; index++) {
    await fields()[index]!.setValue(String(index));
    expect(document.activeElement).toBe(fields()[index + 1]!.element);
    expect(auth.signIn).not.toHaveBeenCalled();
  }
  await fields()[5]!.setValue('5');
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith('challenge-1', '012345');
  expect(values()).toEqual(['0', '1', '2', '3', '4', '5']);
  expect(fields().every((field) => field.element.disabled)).toBe(true);
  expect(wrapper!.get('[role="status"]').text()).toBe('正在验证并登录…');
  await wrapper!.get('form').trigger('submit');
  await paste(0, '012345');
  expect(auth.signIn).toHaveBeenCalledTimes(1);
  finish(true);
  await flushPromises();
  expect(wrapper!.emitted('close')).toHaveLength(1);
});

it.each([true, false])(
  'waits for a pending verification across expiry (success: %s)',
  async (success) => {
    vi.mocked(auth.requestCode).mockResolvedValueOnce({
      challengeId: 'pending',
      expiresIn: 2,
      resendAfter: 0,
    });
    await open();
    let finish!: (ok: boolean) => void;
    vi.mocked(auth.signIn).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await paste(0, '012345');
    await vi.advanceTimersByTimeAsync(2000);
    expect(wrapper!.get('[role="status"]').text()).toBe('正在验证并登录…');
    expect(wrapper!.get<HTMLButtonElement>('.auth-resend').element.disabled).toBe(true);
    expect(toastItems.value).toHaveLength(0);
    finish(success);
    await flushPromises();
    if (success) {
      expect(wrapper!.emitted('close')).toHaveLength(1);
      expect(toastItems.value).toHaveLength(0);
    } else {
      expect(wrapper!.emitted('close')).toBeUndefined();
      expect(toastItems.value[0]?.message).toBe('验证码已过期，请重新发送。');
      expect(wrapper!.get<HTMLButtonElement>('.auth-resend').element.disabled).toBe(false);
    }
  },
);

it('filters non-ASCII digits without leaving invalid DOM values', async () => {
  await open();
  await fields()[0]!.setValue('a１２三');
  expect(values()).toEqual(['', '', '', '', '', '']);
  await fields()[0]!.setValue('a0');
  expect(values()).toEqual(['0', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[1]!.element);
  expect(auth.signIn).not.toHaveBeenCalled();
});

it('deletes in place, moves back from an empty field and supports arrow navigation and selection', async () => {
  await open();
  await fields()[0]!.setValue('1');
  await fields()[1]!.setValue('2');
  await fields()[2]!.trigger('keydown', { key: 'Backspace' });
  expect(values()).toEqual(['1', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[1]!.element);
  await fields()[1]!.trigger('keydown', { key: 'Backspace' });
  expect(values()).toEqual(['', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[0]!.element);
  await fields()[0]!.setValue('9');
  await fields()[0]!.trigger('keydown', { key: 'Backspace' });
  expect(values()[0]).toBe('');
  expect(document.activeElement).toBe(fields()[0]!.element);
  await fields()[1]!.setValue('2');
  await fields()[2]!.trigger('keydown', { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(fields()[1]!.element);
  expect(fields()[1]!.element.selectionStart).toBe(0);
  expect(fields()[1]!.element.selectionEnd).toBe(1);
  await fields()[1]!.trigger('keydown', { key: 'ArrowRight' });
  expect(document.activeElement).toBe(fields()[2]!.element);
  await fields()[0]!.trigger('keydown', { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(fields()[0]!.element);
  expect(auth.signIn).not.toHaveBeenCalled();
});

it('waits for all six positions after deleting a middle digit', async () => {
  await open();
  await paste(0, '12345');
  await fields()[2]!.setValue('');
  await fields()[5]!.setValue('6');
  expect(auth.signIn).not.toHaveBeenCalled();
  vi.mocked(auth.signIn).mockResolvedValue(true);
  await fields()[2]!.setValue('3');
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith('challenge-1', '123456');
});

it('handles backspace editing events from soft keyboards without a named keydown', async () => {
  await open();
  await fields()[0]!.setValue('1');
  await fields()[1]!.setValue('2');
  const event = new InputEvent('beforeinput', {
    inputType: 'deleteContentBackward',
    bubbles: true,
    cancelable: true,
  });
  fields()[2]!.element.dispatchEvent(event);
  await nextTick();
  expect(event.defaultPrevented).toBe(true);
  expect(values()).toEqual(['1', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[1]!.element);
  expect(auth.signIn).not.toHaveBeenCalled();
});

it('distributes an entire pasted code from any field and submits automatically', async () => {
  await open();
  vi.mocked(auth.signIn).mockResolvedValue(true);
  await fields()[0]!.setValue('9');
  await paste(3, '01 23-45');
  expect(values()).toEqual(['0', '1', '2', '3', '4', '5']);
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith('challenge-1', '012345');
});

it('places partial pastes at the focused field and ignores pastes without digits', async () => {
  await open();
  await paste(0, 'ab');
  expect(values()).toEqual(['', '', '', '', '', '']);
  await paste(2, '7 8');
  expect(values()).toEqual(['', '', '7', '8', '', '']);
  expect(document.activeElement).toBe(fields()[4]!.element);
  expect(auth.signIn).not.toHaveBeenCalled();
});

it('handles the browser filling the complete one-time code in a single input event', async () => {
  await open();
  vi.mocked(auth.signIn).mockResolvedValue(true);
  await fields()[0]!.setValue('098765');
  expect(values()).toEqual(['0', '9', '8', '7', '6', '5']);
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith('challenge-1', '098765');
});

it('clears a failed attempt and focuses the first field, allowing the same code to be retried', async () => {
  await open();
  await paste(0, '123456');
  expect(values()).toEqual(['', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[0]!.element);
  expect(wrapper!.get('#auth-code-status').text()).toContain('请重新输入验证码');
  expect(toastItems.value[0]?.message).toBe('请重新输入验证码');
  expect(fields()[0]!.attributes('aria-invalid')).toBe('true');
  await nextTick();
  expect(auth.signIn).toHaveBeenCalledTimes(1);
  vi.mocked(auth.signIn).mockResolvedValue(true);
  await paste(0, '123456');
  expect(auth.signIn).toHaveBeenCalledTimes(2);
  expect(wrapper!.emitted('close')).toHaveLength(1);
});

it('enables resend at the deadline and clears the old code only after a successful resend', async () => {
  await open();
  await paste(0, '123');
  const resend = () => wrapper!.get<HTMLButtonElement>('.auth-resend');
  expect(resend().element.disabled).toBe(true);
  await vi.advanceTimersByTimeAsync(59_000);
  expect(resend().text()).toBe('1 秒后重新发送');
  await vi.advanceTimersByTimeAsync(1000);
  expect(resend().element.disabled).toBe(false);
  expect(resend().text()).toBe('重新发送验证码');
  vi.mocked(auth.requestCode).mockResolvedValueOnce(null);
  await resend().trigger('click');
  await flushPromises();
  expect(values()).toEqual(['1', '2', '3', '', '', '']);
  vi.mocked(auth.requestCode).mockResolvedValueOnce({
    challengeId: 'challenge-2',
    expiresIn: 300,
    resendAfter: 60,
  });
  await resend().trigger('click');
  await flushPromises();
  expect(values()).toEqual(['', '', '', '', '', '']);
  expect(document.activeElement).toBe(fields()[0]!.element);
  expect(resend().element.disabled).toBe(true);
  vi.mocked(auth.signIn).mockResolvedValue(true);
  await paste(0, '654321');
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith('challenge-2', '654321');
});

it('blocks expired codes and permits a new challenge', async () => {
  await open();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(wrapper!.find('[role="timer"]').exists()).toBe(false);
  expect(wrapper!.get('#auth-code-status').text()).toContain('验证码已过期，请重新发送。');
  expect(toastItems.value[0]?.message).toBe('验证码已过期，请重新发送。');
  expect(fields().every((field) => field.element.disabled)).toBe(true);
  await paste(0, '123456');
  await wrapper!.get('form').trigger('submit');
  expect(auth.signIn).not.toHaveBeenCalled();
  vi.mocked(auth.requestCode).mockResolvedValueOnce({
    challengeId: 'challenge-2',
    expiresIn: 300,
    resendAfter: 60,
  });
  await wrapper!.get('.auth-resend').trigger('click');
  await flushPromises();
  expect(fields()[0]!.element.disabled).toBe(false);
  expect(document.activeElement).toBe(fields()[0]!.element);
});

it('keeps the email form available when sending fails', async () => {
  vi.mocked(auth.requestCode).mockResolvedValueOnce(null);
  await open();
  expect(fields()).toHaveLength(0);
  expect(wrapper!.get<HTMLInputElement>('input[type="email"]').element.value).toBe(
    'person@example.test',
  );
  expect(wrapper!.find('button').exists()).toBe(false);
  expect(authTitleAction().canSubmit).toBe(true);
  expect(authTitleAction().label).toBe('发送验证码');
});

it('ignores verification completion after the window has closed', async () => {
  await open();
  let finish!: (value: boolean) => void;
  vi.mocked(auth.signIn).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await paste(0, '123456');
  const closed = wrapper!;
  closed.unmount();
  wrapper = undefined;
  finish(true);
  await flushPromises();
  expect(closed.emitted('close')).toBeUndefined();
});

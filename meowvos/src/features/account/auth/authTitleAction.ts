import { reactive } from 'vue';

export interface AuthTitleActionState {
  label: string;
  canSubmit: boolean;
  busy: boolean;
  submit: () => void;
}

const state = reactive<AuthTitleActionState>({
  label: '',
  canSubmit: false,
  busy: false,
  submit: () => {},
});

/** 登录窗口标题栏确认按钮与窗口内容共享的状态。 */
export function authTitleAction(): AuthTitleActionState {
  return state;
}

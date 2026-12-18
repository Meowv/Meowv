import { reactive } from 'vue';

export interface ExploreFolderTitleState {
  visible: boolean;
  added: boolean;
  disabled: boolean;
  label: string;
  open: (event: MouseEvent) => void;
}

const state = reactive<ExploreFolderTitleState>({
  visible: false,
  added: false,
  disabled: true,
  label: '',
  open: () => {},
});

/** 收藏夹窗口标题栏的「添加为文件夹」按钮与窗口内容共享的状态。 */
export function exploreFolderTitleAction(): ExploreFolderTitleState {
  return state;
}

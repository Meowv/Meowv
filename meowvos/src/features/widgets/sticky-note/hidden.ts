import { reactive } from 'vue';

/** 便笺小组件的内容隐藏状态，按小组件实例区分，仅当前页面会话有效。 */
export const hiddenNoteWidgets = reactive(new Set<string>());

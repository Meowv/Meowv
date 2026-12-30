import type { InjectionKey, Ref } from 'vue';

export const WINDOW_HEADER_TITLE: InjectionKey<Ref<HTMLElement | null>> =
  Symbol('window-header-title');

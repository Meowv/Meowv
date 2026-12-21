import { reactive } from 'vue';

export function createPoetryDetailState() {
  return reactive({ translated: false });
}

export type PoetryDetailState = ReturnType<typeof createPoetryDetailState>;

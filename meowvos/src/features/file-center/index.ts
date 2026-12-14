import { defineAsyncComponent } from 'vue';
export { useFileCenter } from './center';
export const FileCenterDialog = defineAsyncComponent(() => import('./FileCenterDialog.vue'));

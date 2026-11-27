import { ref } from 'vue'

/** Set by router guards and consumed by App.vue to show a loading placeholder. */
export const routeLoading = ref(false)

import { reactive } from 'vue';

export function createClockAppState() {
  return reactive({ sidebarOpen: true, pickerOpen: false, canAddCity: false });
}

export type ClockAppState = ReturnType<typeof createClockAppState>;

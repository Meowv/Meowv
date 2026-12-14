import { reactive } from 'vue';

export function createClockAppState() {
  return reactive({ sidebarOpen: true, pickerOpen: false });
}

export type ClockAppState = ReturnType<typeof createClockAppState>;

import { afterEach, expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import { mediaSidebarState, mediaSidebarViewCommand } from './sidebarState';

const state = mediaSidebarState('radio');
afterEach(() => {
  state.narrow = false;
  state.sidebarOpen = true;
  state.drawerOpen = false;
  state.userChanged = false;
});

it('地区列表命令复用电台当前宽窗导航，不读取旧描述里的展开状态', () => {
  const descriptor = mediaSidebarViewCommand('radio', defaultT);
  expect(descriptor.id).toBe('view.toggle-sidebar');
  expect(descriptor.label).toBe('隐藏地区列表');
  expect(descriptor.expanded).toBe(true);
  state.setSidebar(false);
  descriptor.invoke();
  expect(state.sidebarOpen).toBe(true);
  expect(state.drawerOpen).toBe(false);
});

it('窄窗只切瞬态抽屉，不覆盖宽窗选择；控制关系保持稳定', () => {
  state.narrow = true;
  state.sidebarOpen = false;
  const descriptor = mediaSidebarViewCommand('radio', defaultT);
  expect(descriptor.label).toBe('显示地区列表');
  expect(descriptor.controls).toBe('radio-app-sidebar');
  descriptor.invoke();
  expect(state.drawerOpen).toBe(true);
  expect(mediaSidebarViewCommand('radio', defaultT).label).toBe('隐藏地区列表');
  expect(state.sidebarOpen).toBe(false);
  state.closeDrawer();
  expect(state.drawerOpen).toBe(false);
  expect(state.userChanged).toBe(false);
});

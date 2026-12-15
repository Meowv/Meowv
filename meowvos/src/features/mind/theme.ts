import { defaultT } from '@/i18n';
import type { Theme } from 'mind-elixir';
import type { MindThemeId } from './types';
interface MindThemeOption {
  id: MindThemeId;
  label: string;
  accent: string;
  darkAccent: string;
  rootLight: string;
  rootDark: string;
  palette: string[];
}

export const MIND_THEME_OPTIONS: MindThemeOption[] = [
  {
    id: 'studio-light',
    label: defaultT('mind.classic'),
    accent: '#2563a8',
    darkAccent: '#93c5fd',
    rootLight: '#2563a8',
    rootDark: '#1d4e89',
    palette: ['#2563a8', '#3b82f6', '#0ea5e9', '#1d4ed8', '#0284c7', '#0369a1'],
  },
  {
    id: 'studio-dark',
    label: defaultT('mind.night'),
    accent: '#334155',
    darkAccent: '#cbd5e1',
    rootLight: '#334155',
    rootDark: '#273449',
    palette: ['#334155', '#475569', '#64748b', '#0f172a', '#1e293b', '#94a3b8'],
  },
  {
    id: 'green',
    label: defaultT('mind.green'),
    accent: '#16805f',
    darkAccent: '#6ee7b7',
    rootLight: '#16805f',
    rootDark: '#16604d',
    palette: ['#16805f', '#22a06b', '#0f766e', '#14b8a6', '#65a30d', '#4d7c0f'],
  },
  {
    id: 'blue',
    label: defaultT('mind.blue'),
    accent: '#087ea4',
    darkAccent: '#7dd3fc',
    rootLight: '#087ea4',
    rootDark: '#155e75',
    palette: ['#087ea4', '#0284c7', '#0891b2', '#0e7490', '#0369a1', '#06b6d4'],
  },
  {
    id: 'orange',
    label: defaultT('mind.orange'),
    accent: '#bf6518',
    darkAccent: '#fdba74',
    rootLight: '#bf6518',
    rootDark: '#8d4b1a',
    palette: ['#bf6518', '#ea7a22', '#d97706', '#f59e0b', '#c2410c', '#eab308'],
  },
  {
    id: 'mono',
    label: defaultT('mind.mono'),
    accent: '#4b5563',
    darkAccent: '#d1d5db',
    rootLight: '#4b5563',
    rootDark: '#374151',
    palette: ['#4b5563', '#6b7280', '#374151', '#9ca3af', '#52525b', '#71717a'],
  },
];

function getMindThemeOption(themeId: MindThemeId): MindThemeOption {
  return MIND_THEME_OPTIONS.find((theme) => theme.id === themeId) ?? MIND_THEME_OPTIONS[0];
}

export function getMindAccent(themeId: MindThemeId, appTheme: 'light' | 'dark'): string {
  const theme = getMindThemeOption(themeId);
  return appTheme === 'dark' ? theme.darkAccent : theme.accent;
}

export function getTheme(themeId: MindThemeId, appTheme: 'light' | 'dark'): Theme {
  const dark = appTheme === 'dark';
  const theme = getMindThemeOption(themeId);
  const accent = getMindAccent(themeId, appTheme);
  return {
    name: `${theme.label}${dark ? defaultT('documents.dark') : defaultT('mind.light')}`,
    type: appTheme,
    palette: theme.palette,
    cssVar: {
      '--root-color': '#ffffff',
      '--root-bgcolor': dark ? theme.rootDark : theme.rootLight,
      '--root-border-color': accent,
      '--main-border': `1.5px solid ${accent}`,
      '--main-color': dark ? '#e2e8f0' : '#334155',
      '--main-bgcolor': dark ? '#171b22' : '#ffffff',
      '--main-bgcolor-transparent': dark ? 'rgba(23, 27, 34, 0.88)' : 'rgba(255, 255, 255, 0.9)',
      '--color': dark ? '#dbe4ee' : '#334155',
      '--bgcolor': dark ? '#171b22' : '#f8fafc',
      '--selected': accent,
      '--accent-color': accent,
      '--panel-color': dark ? '226, 232, 240' : '30, 41, 59',
      '--panel-bgcolor': dark ? '30, 41, 59' : '255, 255, 255',
      '--panel-border-color': dark ? '#3b82f6' : '#93c5fd',
    },
  };
}

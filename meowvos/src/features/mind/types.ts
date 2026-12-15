export type MindDirection = 'left' | 'right' | 'both' | 'down';
export type MindThemeId = 'studio-light' | 'studio-dark' | 'green' | 'blue' | 'orange' | 'mono';

export interface MindDocumentSettings {
  themeId: MindThemeId;
  direction: MindDirection;
  background: string;
  exportScale: 1 | 2 | 3;
  exportBackground: 'transparent' | 'document';
}

export const DEFAULT_MIND_SETTINGS: MindDocumentSettings = {
  themeId: 'studio-light',
  direction: 'both',
  background: '#f8fafc',
  exportScale: 2,
  exportBackground: 'document',
};

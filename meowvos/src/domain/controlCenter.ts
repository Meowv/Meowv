export const MIN_PAGE_BRIGHTNESS = 30;

export const CONTROL_SPANS = {
  '1x1': { cols: 1, rows: 1 },
  '2x1': { cols: 2, rows: 1 },
  '2x2': { cols: 2, rows: 2 },
  '4x1': { cols: 4, rows: 1 },
  '4x2': { cols: 4, rows: 2 },
} as const;

export type ControlSize = keyof typeof CONTROL_SPANS;
export type ControlPosition = { col: number; row: number };

export interface ControlCenterItem {
  id: string;
  controlId: string;
  size: ControlSize;
  position: ControlPosition;
}

export interface ControlCenterLayout {
  version: 1;
  items: ControlCenterItem[];
  menuBar: string[];
  brightness?: number;
  /** 后续用户保存的布局不再按旧版默认布局推断媒体卡片类型。 */
  mediaLayoutExplicit?: true;
}

import type { Component, CSSProperties } from 'vue';
import type { WindowPlacement } from '@/shared/windows/geometry';

export interface WindowGateway {
  openWindow: (id: string, title: string, placement: WindowPlacement, payloadId?: string) => void;
  closeWindow: (id: string, transferFocusTo?: string) => void;
  payloadFor: (id: string) => string | undefined;
}

export interface WindowView {
  title: string;
  component: Component;
  key?: string;
  props?: Record<string, unknown>;
  listeners?: Record<string, (...args: never[]) => void>;
  strongGlass?: boolean;
  headerStyle?: CSSProperties;
  titleStyle?: CSSProperties;
  tintedHeader?: boolean;
  edit?: { label: string; run: () => void };
  titleAction?: { component: Component; props: Record<string, unknown> };
}

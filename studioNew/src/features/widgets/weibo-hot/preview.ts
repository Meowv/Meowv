import type { WeiboHotPayload } from '@/core/api/types';
import { previewDate } from '../runtime/previewDate';

/** 图库示例：用多条带标签和热度的条目展示卡片在宽/窄尺寸下的完整效果。 */
const SAMPLE_ROWS: ReadonlyArray<{ key: string; heat: number; tag?: string }> = [
  { key: 'widget.gallery.sampleTopic', heat: 1280000, tag: '沸' },
  { key: 'widget.gallery.sampleVideo', heat: 960000, tag: '热' },
  { key: 'widget.gallery.sampleConcert', heat: 850000, tag: '新' },
  { key: 'widget.gallery.sampleNightRun', heat: 720000 },
  { key: 'widget.gallery.sampleTravelGuide', heat: 640000, tag: '沸' },
  { key: 'widget.gallery.sampleFoodMap', heat: 580000, tag: '热' },
  { key: 'widget.gallery.samplePanda', heat: 490000, tag: '暖' },
  { key: 'widget.gallery.sampleMoon', heat: 430000 },
  { key: 'widget.gallery.sampleDrama', heat: 380000, tag: '新' },
  { key: 'widget.gallery.sampleTech', heat: 320000, tag: '爆' },
  { key: 'widget.gallery.sampleBook', heat: 270000 },
  { key: 'widget.gallery.sampleForecast', heat: 210000, tag: '暖' },
];

export function previewWeiboHot(t: (key: string) => string): WeiboHotPayload {
  return {
    updatedAt: previewDate(),
    items: SAMPLE_ROWS.map(({ key, heat, tag }, index) => ({
      title: t(key),
      rank: index + 1,
      heat,
      ...(tag ? { tag } : {}),
    })),
  };
}

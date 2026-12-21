import type { WidgetConfig } from '@/domain/widget';
import type { WidgetDefinition } from '../contract';

const tones = ['classic', 'soft'] as const;
const feedbacks = ['merit', 'plus', 'off'] as const;
export type Tone = (typeof tones)[number];
export type Feedback = (typeof feedbacks)[number];
const option = (value: string) => ({ value, labelKey: 'widget.woodenFish.' + value });

export function fishConfig(config?: WidgetConfig): Required<WidgetConfig<'woodenFish'>> {
  const source = config?.widgetType === 'woodenFish' ? config : undefined;
  const tone = source?.tone === 'soft' ? 'soft' : 'classic';
  const feedback = feedbacks.find((value) => value === source?.feedback) ?? 'merit';
  if (source?.tone === tone && source.feedback === feedback && Object.keys(source).length === 3)
    return source as Required<WidgetConfig<'woodenFish'>>;
  return { widgetType: 'woodenFish', tone, feedback };
}

export const woodenFishDefinition: WidgetDefinition<'woodenFish'> = {
  type: 'woodenFish',
  meta: {
    icon: 'woodenFish',
    order: 65,
    labelKey: 'widget.woodenFish',
    keywords: ['木鱼', '功德', 'muyu', 'wooden fish'],
    source: 'local',
  },
  card: () => import('./WoodenFishWidget.vue'),
  layout: { defaultSize: 'medium', sizes: ['medium'] },
  interaction: { interactive: true },
  config: {
    compact: true,
    default: () => fishConfig(),
    normalize: fishConfig,
    fields: [
      {
        kind: 'select',
        key: 'tone',
        labelKey: 'widget.woodenFish.tone',
        options: tones.map(option),
      },
      {
        kind: 'select',
        key: 'feedback',
        labelKey: 'widget.woodenFish.feedback',
        options: feedbacks.map(option),
      },
    ],
    backupKeys: ['tone', 'feedback'],
    backupErrorField: ({ tone, feedback }) => {
      if (tone !== undefined && !tones.some((value) => value === tone)) return 'tone';
      if (feedback !== undefined && !feedbacks.some((value) => value === feedback))
        return 'feedback';
    },
  },
};

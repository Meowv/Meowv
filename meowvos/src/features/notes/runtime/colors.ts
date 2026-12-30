import type { CSSProperties } from 'vue';
import type { NoteColor } from '@/domain/note';

const colors: Record<NoteColor, [string, string]> = {
  yellow: ['#fef3c7', '#443b25'],
  orange: ['#fed7aa', '#493427'],
  red: ['#fecaca', '#482d30'],
  pink: ['#fbcfe8', '#442d3c'],
  purple: ['#e9d5ff', '#393149'],
  indigo: ['#c7d2fe', '#30364d'],
  blue: ['#bae6fd', '#263d4c'],
  teal: ['#99f6e4', '#25443f'],
  green: ['#bbf7d0', '#2e4235'],
  gray: ['#e2e8f0', '#343a42'],
  cream: ['#fefce8', '#3e3d32'],
  brown: ['#e7d7c9', '#40372f'],
};

export function paperStyle(color: NoteColor, opacity = 1): CSSProperties {
  const [light, dark] = colors[color];
  return {
    '--note-light': light,
    '--note-dark': dark,
    '--note-background': 'light-dark(var(--note-light), var(--note-dark))',
    '--note-foreground': 'light-dark(#271d17, #fff4e7)',
    '--note-muted': 'light-dark(#615043, #e3cdbb)',
    '--note-accent': 'light-dark(#464076, #ddd0ff)',
    '--note-fill': `${Math.round(opacity * 100)}%`,
    '--note-glass-alpha': `${Math.round(opacity * 80)}%`,
  };
}

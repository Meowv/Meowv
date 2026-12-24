export const themes = {
  glass: '',
  blossom:
    'radial-gradient(ellipse at 90% 10%, #fff3e5, transparent 60%), linear-gradient(140deg,#ffd8e7,#ed9eb7)',
  ocean:
    'radial-gradient(ellipse at 0 100%,#6ce5d6,transparent 70%),linear-gradient(145deg,#daf6ff,#84baff)',
  sunset:
    'radial-gradient(circle at 82% 26%,#fff4bb 0 9%,transparent 9.5%),linear-gradient(155deg,#ffb194,#ffdb95 54%,#ff956e)',
  night:
    'radial-gradient(ellipse at 95% 100%,#8454be,transparent 68%),linear-gradient(145deg,#171c42,#413571)',
  mint: 'radial-gradient(ellipse at 0 0,#f1ffd7,transparent 68%),linear-gradient(145deg,#b5f7cc,#6dd5ba)',
};
export const styles = ['classic', 'minimal', 'flip', 'ring'] as const;
export const repeats = ['none', 'weekly', 'monthly', 'yearly'] as const;
export const hexColor = /^#[a-f0-9]{6}$/i;
export function cardStyle(background = 'glass', photo = '') {
  const color = hexColor.test(background);
  const fill = color
    ? background
    : Object.hasOwn(themes, background)
      ? themes[background as keyof typeof themes]
      : '';
  if (!photo && !fill) return {};
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  const dark = photo || background === 'night' || (color && r * 299 + g * 587 + b * 114 < 145000);
  const ink = dark ? '#fff' : '#152139';
  return {
    background: photo
      ? 'linear-gradient(#080d2199,#080d2180), url("' + photo + '") center / cover'
      : fill,
    '--text': ink,
    '--text-secondary': ink,
    '--meowv-os-accent': ink,
    '--meowv-os-hover': dark ? '#ffffff20' : '#ffffff55',
  };
}

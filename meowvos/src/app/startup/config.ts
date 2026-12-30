export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const FULL = {
  end: 1200,
  progress: { delay: 0, duration: 100 },
  progressOut: { delay: 100, duration: 120 },
  logo: { delay: 100, duration: 380 },
  reveal: { delay: 180, duration: 760 },
  glow: { delay: 180, duration: 670, opacity: 0.08 },
  wallpaper: { delay: 180, duration: 870, scale: 1.035, blur: 6 },
  icon: { delay: 420, duration: 350, stagger: 280, y: 8, scale: 0.94 },
  widget: { delay: 420, duration: 380, stagger: 250, y: 10, scale: 0.98 },
  pagination: { delay: 700, duration: 400 },
  dock: { delay: 680, duration: 470, y: 24 },
  menu: { delay: 780, duration: 400, y: -6 },
};

export const QUICK = {
  end: 480,
  progress: { delay: 0, duration: 60 },
  progressOut: { delay: 60, duration: 90 },
  logo: { delay: 60, duration: 140 },
  reveal: { delay: 80, duration: 340 },
  wallpaper: { delay: 80, duration: 380, scale: 1.015 },
  items: { delay: 155, duration: 245 },
  pagination: { delay: 250, duration: 170 },
  dock: { delay: 245, duration: 195 },
  menu: { delay: 290, duration: 170 },
};

export const VISUAL_WAIT_MS = 350;
export const ANIMATION_TIMEOUT_MS = 1500;
export const LAST_START_KEY = 'meowv-os:last-boot-at';
export const RECENT_START_MS = 30 * 60 * 1000;
export const FADE_MS = 180;
export const SLOW_FRAME_MS = 34;
export const SLOW_FRAME_RUN = 4;

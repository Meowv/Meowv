import { shallowRef } from 'vue';
import type { WallpaperItem } from './catalog/types';

/** 当前详情窗口显示的壁纸；由壁纸应用打开窗口前写入。 */
export const selectedWallpaper = shallowRef<WallpaperItem | null>(null);

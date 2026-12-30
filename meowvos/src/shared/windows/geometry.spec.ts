import { describe, expect, it } from 'vitest';
import { aboutWindowRect, widgetConfigWindowRect } from './geometry';

describe('widgetConfigWindowRect', () => {
  it('在宽视口下居中，宽高上限为配置值', () => {
    expect(widgetConfigWindowRect({ width: 1280, height: 900 })).toEqual({
      x: 320,
      y: 170,
      width: 640,
      height: 560,
    });
  });

  it('在窄视口下收缩宽高，并保持矩形在屏幕内', () => {
    const rect = widgetConfigWindowRect({ width: 480, height: 500 });
    expect(rect).toEqual({ x: 24, y: 48, width: 432, height: 404 });
  });
});

describe('aboutWindowRect', () => {
  it('宽视口下以 420 宽居中，高度取内容上限', () => {
    expect(aboutWindowRect({ width: 1280, height: 900 })).toEqual({
      x: 430,
      y: 170,
      width: 420,
      height: 560,
    });
  });

  it('窄视口下收缩宽度并留在屏幕内', () => {
    expect(aboutWindowRect({ width: 400, height: 500 })).toEqual({
      x: 24,
      y: 48,
      width: 352,
      height: 404,
    });
  });
});

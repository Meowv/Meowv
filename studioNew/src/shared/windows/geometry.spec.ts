import { describe, expect, it } from 'vitest'
import { widgetConfigWindowRect } from './geometry'

describe('widgetConfigWindowRect', () => {
  it('在宽视口下居中，宽高上限为配置值', () => {
    expect(widgetConfigWindowRect({ width: 1280, height: 900 })).toEqual({
      x: 320,
      y: 170,
      width: 640,
      height: 560,
    })
  })

  it('在窄视口下收缩宽高，并保持矩形在屏幕内', () => {
    const rect = widgetConfigWindowRect({ width: 480, height: 500 })
    expect(rect).toEqual({ x: 24, y: 48, width: 432, height: 404 })
  })
})

import type { DesktopLayout } from '@/types/desktop'
import type { RemoteLayout } from '@/core/api/types'
import { omitRetiredWidgets } from '@/features/desktop/engine/layoutEngine'

/**
 * `[JsonExtensionData]` 的结构桥接。
 *
 * 客户端把未建模字段保存在 `DesktopItem.unknownFields`（嵌套对象）中；
 * Studio API 使用 C# `[JsonExtensionData] ExtraFields`，把同样的键**直接写在项上**。
 * 两个方向都必须显式转换，否则往返后服务端会把字段重命名为 `unknownFields` 并丢失原字段。
 *
 * 这些函数是纯函数，线格式桥接可以脱离 Vue 与网络代码单独测试。
 */

/** studio `DesktopItem` 契约直接建模的键。 */
const SERVER_ITEM_KEYS = new Set<string>([
  'id',
  'type',
  'title',
  'url',
  'icon',
  'iconColor',
  'children',
  'widgetType',
  'widgetSize',
  'widgetConfig',
  'widgetOpacity',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 读取方向：把服务端项（未知键内联）转成客户端结构，未知键放入嵌套 `unknownFields`。
 * 若服务端已回显嵌套的 `unknownFields` 对象，会合并进同一映射，而不是作为不透明字段保留。
 */
function normalizeItem(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null)
  const extras: Record<string, unknown> = Object.create(null)

  for (const [key, value] of Object.entries(raw)) {
    if (key === 'unknownFields') {
      if (isRecord(value)) Object.assign(extras, value)
      else extras[key] = value
      continue
    }
    if (SERVER_ITEM_KEYS.has(key)) {
      result[key] = value
      continue
    }
    extras[key] = value
  }

  // 子项同样是项；递归处理，保证嵌套的扩展字段在往返后仍存在。
  if (Array.isArray(result.children)) {
    result.children = result.children.map((child) =>
      isRecord(child) ? normalizeItem(child) : child,
    )
  }

  if (Object.keys(extras).length > 0) result.unknownFields = extras
  return result
}

/** 写入方向：把客户端嵌套的 `unknownFields` 展开回项顶层。 */
function serializeItem(item: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null)
  for (const [key, value] of Object.entries(item)) {
    if (key === 'unknownFields') {
      if (isRecord(value)) {
        for (const [extraKey, extraValue] of Object.entries(value)) {
          if (!SERVER_ITEM_KEYS.has(extraKey) && extraKey !== 'unknownFields') result[extraKey] = extraValue
        }
      }
      continue
    }
    result[key] = value
  }

  if (Array.isArray(result.children)) {
    result.children = result.children.map((child) =>
      isRecord(child) ? serializeItem(child) : child,
    )
  }

  return result
}

function mapLayout(
  layout: DesktopLayout,
  mapItem: (item: Record<string, unknown>) => Record<string, unknown>,
): DesktopLayout {
  const next = clone(layout) as unknown as Record<string, unknown>
  next.pages = (next.pages as unknown[]).map((page) =>
    (page as unknown[]).map((item) => mapItem(item as Record<string, unknown>)),
  )
  next.dock = (next.dock as unknown[]).map((item) => mapItem(item as Record<string, unknown>))
  return next as unknown as DesktopLayout
}

/** 把 `GET /layout` 响应规范化为客户端的嵌套 `unknownFields` 结构。 */
export function normalizeRemoteLayout(envelope: RemoteLayout): RemoteLayout {
  const next = clone(envelope) as unknown as Record<string, unknown>
  if (isRecord(next.layout)) {
    next.layout = omitRetiredWidgets(mapLayout(next.layout as unknown as DesktopLayout, normalizeItem))
  }
  return next as unknown as RemoteLayout
}

/** 把本地布局转换为 `PUT /layout` 期望的线格式。 */
export function serializeLayoutForWire(layout: DesktopLayout): DesktopLayout {
  return mapLayout(layout, serializeItem)
}

/** 用于比较的稳定 JSON：键的顺序与布局含义无关。 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** 比较线格式，不依赖对象属性顺序。 */
export function layoutsEqual(first: DesktopLayout, second: DesktopLayout): boolean {
  return canonicalJson(serializeLayoutForWire(first)) === canonicalJson(serializeLayoutForWire(second))
}

import type { DesktopLayout } from '@/types/desktop'
import type { RemoteLayout } from '@/core/api/types'
import { omitRetiredWidgets } from '@/features/desktop/engine/layoutEngine'

/**
 * Shape bridge for `[JsonExtensionData]`.
 *
 * The client keeps fields it does not model in `DesktopItem.unknownFields` (a nested object). The
 * studio API uses C# `[JsonExtensionData] ExtraFields`, which writes those same keys **inline on the
 * item**. Both directions need an explicit conversion or a round-trip silently renames a field to
 * `unknownFields` on the server and drops the original.
 *
 * These functions are pure so the wire-shape bridge can be tested independently of Vue or network
 * code.
 */

/** Keys the studio `DesktopItem` contract models directly. */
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
 * Read direction: turn an item from the server (unknown keys inline) into the client shape with a
 * nested `unknownFields`. A server that already echoed a nested `unknownFields` object is merged
 * into the same map rather than preserved as an opaque field.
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

  // Children are items too; recurse so nested extras survive the round trip.
  if (Array.isArray(result.children)) {
    result.children = result.children.map((child) =>
      isRecord(child) ? normalizeItem(child) : child,
    )
  }

  if (Object.keys(extras).length > 0) result.unknownFields = extras
  return result
}

/** Write direction: expand the client's nested `unknownFields` back onto the item's top level. */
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

/** Normalises a `GET /layout` response into the client's nested `unknownFields` shape. */
export function normalizeRemoteLayout(envelope: RemoteLayout): RemoteLayout {
  const next = clone(envelope) as unknown as Record<string, unknown>
  if (isRecord(next.layout)) {
    next.layout = omitRetiredWidgets(mapLayout(next.layout as unknown as DesktopLayout, normalizeItem))
  }
  return next as unknown as RemoteLayout
}

/** Converts a local layout into the wire shape expected by `PUT /layout`. */
export function serializeLayoutForWire(layout: DesktopLayout): DesktopLayout {
  return mapLayout(layout, serializeItem)
}

/** Stable JSON for comparisons: key order is irrelevant to a layout's meaning. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Compare the wire shape without depending on object property order. */
export function layoutsEqual(first: DesktopLayout, second: DesktopLayout): boolean {
  return canonicalJson(serializeLayoutForWire(first)) === canonicalJson(serializeLayoutForWire(second))
}

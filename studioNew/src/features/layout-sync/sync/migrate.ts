import {
  DESKTOP_LIMITS,
  WIDGET_SIZES,
  WIDGET_TYPES,
  clampStickyNoteContent,
  countCodePoints,
  type DesktopItem,
  type DesktopItemType,
  type DesktopLayout,
  type WidgetConfig,
  type WidgetSize,
  type WidgetType,
} from '@/types/desktop'
import { checkLinkUrl } from './urlPolicy'

/**
 * Import of a layout produced by the 原前端.
 *
 *   • **Shape discovery.** The original persisted `{desktopItems}`, `{items}`, and `{pages, dock}`;
 *     Zustand additionally wrapped all of it in `{state, version}`. All are accepted.
 *   • **AI removal.** `aiAgent` widgets are dropped and counted; ordinary AI *websites* are links
 *     and are preserved.
 *   • **Safety.** A stored `javascript:` URL was executable on every load in the original.
 *     Unsafe links fail the import by default.
 *   • **Losslessness.** Anything this version does not model is kept in `unknownFields`, so a
 *     later save does not silently delete it. See `normalize.ts` for the server's inline
 *     `[JsonExtensionData]` shape.
 */

export type ImportSeverity = 'error' | 'warning'

export interface ImportIssue {
  severity: ImportSeverity
  code: string
  path: string
  message: string
}

export interface ImportStats {
  removedAiItems: number
  sourceItems: number
  keptItems: number
  repairedUrls: number
  clampedNotes: number
  regeneratedIds: number
  pages: number
  dockItems: number
}

export interface ImportResult {
  ok: boolean
  layout: DesktopLayout | null
  stats: ImportStats
  issues: ImportIssue[]
}

export interface ImportOptions {
  unsafeUrlPolicy?: 'reject' | 'drop'
  onUnknownWidget?: 'drop' | 'reject'
}

const REMOVED_WIDGET_TYPES = new Set(['aiAgent', 'ai', 'aiAssistant', 'mcp'])

const VALID_WIDGET_TYPES = new Set<string>(WIDGET_TYPES)
const VALID_WIDGET_SIZES = new Set<string>(WIDGET_SIZES)
const VALID_ITEM_TYPES = new Set<string>(['app', 'link', 'folder', 'widget'])

/**
 * Item keys this version models. Anything else is copied into `unknownFields` — the client-side
 * counterpart of the server's `[JsonExtensionData]`.
 */
const KNOWN_ITEM_KEYS = new Set<string>([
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
  'unknownFields',
])

function collectUnknownFields(raw: Record<string, unknown>): Record<string, unknown> | undefined {
  let extras: Record<string, unknown> | undefined
  for (const key of Object.keys(raw)) {
    if (KNOWN_ITEM_KEYS.has(key)) continue
    extras ??= {}
    extras[key] = raw[key]
  }
  const nested = isRecord(raw.unknownFields) ? raw.unknownFields : null
  if (nested) {
    extras ??= {}
    for (const [key, value] of Object.entries(nested)) extras[key] = value
  }
  return extras
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function nextGeneratedId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `imported-${crypto.randomUUID()}`
  }
  return `imported-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

interface LocatedLayout {
  pages: unknown[]
  dock: unknown[]
  root: string
  flat: boolean
}

function locateLayout(raw: unknown): LocatedLayout | null {
  if (!isRecord(raw)) return null

  const state = isRecord(raw.state) ? raw.state : null
  const candidates: Array<{ node: Record<string, unknown>; root: string }> = []
  if (state) candidates.push({ node: state, root: 'state' })
  candidates.push({ node: raw, root: 'root' })

  for (const { node, root } of candidates) {
    const inner = isRecord(node.layout) ? node.layout : node
    if (Array.isArray(inner.pages)) {
      return {
        pages: inner.pages,
        dock: Array.isArray(inner.dock) ? inner.dock : [],
        root: isRecord(node.layout) ? `${root}.layout` : root,
        flat: false,
      }
    }
  }

  for (const { node, root } of candidates) {
    for (const key of ['desktopItems', 'items'] as const) {
      const value = node[key]
      if (Array.isArray(value)) {
        return { pages: [value], dock: [], root: `${root}.${key}`, flat: true }
      }
    }
  }

  return null
}

interface NormalizeContext {
  issues: ImportIssue[]
  stats: ImportStats
  seenIds: Set<string>
  options: Required<ImportOptions>
}

function issue(ctx: NormalizeContext, severity: ImportSeverity, code: string, path: string, message: string): void {
  ctx.issues.push({ severity, code, path, message })
}

function inferType(node: Record<string, unknown>): DesktopItemType | null {
  const declared = asString(node.type)
  if (declared && VALID_ITEM_TYPES.has(declared)) return declared as DesktopItemType

  if (Array.isArray(node.children)) return 'folder'
  if (Array.isArray(node.widgetType) || asString(node.widgetType)) return 'widget'
  if (typeof node.url === 'string') return 'link'
  return null
}

function resolveId(ctx: NormalizeContext, rawId: unknown, path: string): string {
  const candidate = asString(rawId)?.trim()

  if (!candidate) {
    ctx.stats.regeneratedIds++
    issue(ctx, 'warning', 'missing_id', path, 'Item had no id; a new one was generated.')
    return nextGeneratedId()
  }

  if (ctx.seenIds.has(candidate)) {
    ctx.stats.regeneratedIds++
    issue(ctx, 'warning', 'duplicate_id', path, `Duplicate id '${candidate}'; a new id was generated.`)
    return nextGeneratedId()
  }

  return candidate
}

function normalizeWidgetSize(value: unknown, path: string, ctx: NormalizeContext): WidgetSize {
  const candidate = asString(value)
  if (candidate && VALID_WIDGET_SIZES.has(candidate)) return candidate as WidgetSize

  if (candidate) {
    issue(ctx, 'warning', 'invalid_widget_size', path, `Unknown widget size '${candidate}'; 'medium' was assumed.`)
  }
  return 'medium'
}

function normalizeWidgetConfig(
  value: unknown,
  widgetType: WidgetType,
  path: string,
  ctx: NormalizeContext,
): WidgetConfig {
  const source = isRecord(value) ? value : {}

  if (source.widgetType !== undefined && source.widgetType !== widgetType) {
    issue(
      ctx,
      'warning',
      'widget_config_mismatch',
      `${path}.widgetConfig`,
      `Config declared '${String(source.widgetType)}' but item declared '${widgetType}'; the item wins.`,
    )
  }

  switch (widgetType) {
    case 'stickyNote': {
      const rawContent = asString(source.content) ?? ''
      const clamped = clampStickyNoteContent(rawContent)
      if (clamped !== rawContent) {
        ctx.stats.clampedNotes++
        issue(
          ctx,
          'warning',
          'sticky_note_truncated',
          `${path}.widgetConfig.content`,
          `Note had ${countCodePoints(rawContent)} characters and was shortened to ${DESKTOP_LIMITS.maxStickyNoteCodePoints}.`,
        )
      }
      const config: WidgetConfig = { widgetType: 'stickyNote', content: clamped }
      const color = asString(source.color)
      if (color) {
        config.color = color as NonNullable<Extract<WidgetConfig, { widgetType: 'stickyNote' }>['color']>
      }
      return config
    }

    case 'weather': {
      const config: WidgetConfig = { widgetType: 'weather' }
      const city = asString(source.city)
      if (city) config.city = city
      const unit = asString(source.unit)
      if (unit === 'C' || unit === 'F') config.unit = unit
      return config
    }

    case 'countdown': {
      return {
        widgetType: 'countdown',
        targetDate: asString(source.targetDate) ?? '',
        eventName: asString(source.eventName) ?? '',
      }
    }

    case 'clock': {
      const config: WidgetConfig = { widgetType: 'clock' }
      const timezone = asString(source.timezone)
      if (timezone) config.timezone = timezone
      return config
    }

    case 'githubTrending': {
      const config: WidgetConfig = { widgetType: 'githubTrending' }
      const language = asString(source.language)
      if (language) config.language = language
      const since = asString(source.since)
      if (since) config.since = since
      return config
    }

    case 'stock': {
      const watchlist = Array.isArray(source.watchlist)
        ? source.watchlist.filter(isRecord).map((entry) => ({
            symbol: asString(entry.symbol) ?? '',
            name: asString(entry.name) ?? '',
            market: (asString(entry.market) === 'HK' || asString(entry.market) === 'CN'
              ? asString(entry.market)
              : 'US') as 'US' | 'HK' | 'CN',
          }))
        : []
      return { widgetType: 'stock', watchlist }
    }

    case 'exchangeRate': {
      const pairs = Array.isArray(source.pairs)
        ? source.pairs.filter(isRecord).map((entry) => ({
            from: asString(entry.from) ?? '',
            to: asString(entry.to) ?? '',
          }))
        : []
      return { widgetType: 'exchangeRate', pairs }
    }

    case 'calendar':
    case 'systemMonitor':
    case 'itTools':
    case 'calculator':
    case 'bilibiliHot':
    case 'xiaohongshuHot':
    case 'weiboHot':
    case 'bbcNews':
      return { widgetType }
  }
}

function normalizeItem(
  raw: unknown,
  path: string,
  depth: number,
  ctx: NormalizeContext,
  ancestors: ReadonlySet<unknown>,
): DesktopItem | null {
  if (!isRecord(raw)) {
    issue(ctx, 'error', 'invalid_item', path, 'Item is not an object.')
    return null
  }

  if (ancestors.has(raw)) {
    issue(ctx, 'error', 'cyclic_item', path, 'Item contains itself.')
    return null
  }

  ctx.stats.sourceItems++

  const type = inferType(raw)
  if (!type) {
    issue(ctx, 'error', 'unknown_item_type', path, 'Item has no recognisable type and was not imported.')
    return null
  }

  const declaredWidgetType = asString(raw.widgetType)
  const configWidgetType = isRecord(raw.widgetConfig) ? asString(raw.widgetConfig.widgetType) : undefined
  const widgetTypeCandidate = declaredWidgetType ?? configWidgetType

  if (type === 'widget' && widgetTypeCandidate && REMOVED_WIDGET_TYPES.has(widgetTypeCandidate)) {
    ctx.stats.removedAiItems++
    issue(ctx, 'warning', 'removed_ai_widget', path, `Removed AI widget '${widgetTypeCandidate}'.`)
    return null
  }

  const id = resolveId(ctx, raw.id, path)
  const title = asString(raw.title)?.trim() ?? ''
  if (title === '') {
    issue(ctx, 'warning', 'empty_title', path, 'Item has no title; the label will be blank.')
  }

  const base: DesktopItem = { id, type, title }

  const unknownFields = collectUnknownFields(raw)
  if (unknownFields) base.unknownFields = unknownFields

  const icon = asString(raw.icon)
  if (icon) base.icon = icon
  const iconColor = asString(raw.iconColor)
  if (iconColor) base.iconColor = iconColor

  if (type === 'widget') {
    if (!widgetTypeCandidate) {
      issue(ctx, 'error', 'widget_without_type', path, 'Widget has no widgetType and was not imported.')
      return null
    }

    if (!VALID_WIDGET_TYPES.has(widgetTypeCandidate)) {
      if (ctx.options.onUnknownWidget === 'reject') {
        issue(ctx, 'error', 'unknown_widget_type', path, `Unknown widget type '${widgetTypeCandidate}'.`)
        return null
      }
      ctx.stats.removedAiItems++
      issue(ctx, 'warning', 'removed_unknown_widget', path, `Removed unrecognised widget type '${widgetTypeCandidate}'.`)
      return null
    }

    const widgetType = widgetTypeCandidate as WidgetType
    base.widgetType = widgetType
    base.widgetSize = normalizeWidgetSize(raw.widgetSize, path, ctx)
    base.widgetConfig = normalizeWidgetConfig(raw.widgetConfig, widgetType, path, ctx)

    const opacity = asFiniteNumber(raw.widgetOpacity)
    if (opacity !== undefined) {
      if (opacity < DESKTOP_LIMITS.minWidgetOpacity || opacity > DESKTOP_LIMITS.maxWidgetOpacity) {
        const clamped = Math.min(
          DESKTOP_LIMITS.maxWidgetOpacity,
          Math.max(DESKTOP_LIMITS.minWidgetOpacity, opacity),
        )
        issue(ctx, 'warning', 'opacity_clamped', `${path}.widgetOpacity`, `Opacity ${opacity} was clamped to ${clamped}.`)
        base.widgetOpacity = clamped
      } else {
        base.widgetOpacity = opacity
      }
    }

    ctx.seenIds.add(id)
    ctx.stats.keptItems++
    return base
  }

  if (type === 'folder') {
    const rawChildren = Array.isArray(raw.children) ? raw.children : []

    if (depth >= DESKTOP_LIMITS.maxFolderDepth && rawChildren.length > 0) {
      issue(ctx, 'error', 'folder_too_deep', path, `Folder nesting exceeds ${DESKTOP_LIMITS.maxFolderDepth}.`)
      return null
    }

    const nextAncestors = new Set(ancestors)
    nextAncestors.add(raw)

    const children: DesktopItem[] = []
    for (let i = 0; i < rawChildren.length; i++) {
      const child = normalizeItem(rawChildren[i], `${path}.children[${i}]`, depth + 1, ctx, nextAncestors)
      if (child) children.push(child)
    }

    base.children = children
    ctx.seenIds.add(id)
    ctx.stats.keptItems++
    return base
  }

  const url = asString(raw.url)
  if (type === 'link') {
    const check = checkLinkUrl(url)
    if (!check.ok) {
      if (ctx.options.unsafeUrlPolicy === 'drop') {
        ctx.stats.repairedUrls++
        issue(ctx, 'warning', 'dropped_unsafe_url', `${path}.url`, `${check.reason} The link was dropped.`)
        return null
      }
      issue(ctx, 'error', 'unsafe_url', `${path}.url`, `${check.reason} Import aborted.`)
      return null
    }
    base.url = url
  } else if (url) {
    const check = checkLinkUrl(url)
    if (check.ok) {
      base.url = url
    } else {
      issue(ctx, 'warning', 'ignored_app_url', `${path}.url`, 'App url is not a safe http/https URL and was ignored.')
    }
  }

  ctx.seenIds.add(id)
  ctx.stats.keptItems++
  return base
}

function emptyStats(): ImportStats {
  return {
    removedAiItems: 0,
    sourceItems: 0,
    keptItems: 0,
    repairedUrls: 0,
    clampedNotes: 0,
    regeneratedIds: 0,
    pages: 0,
    dockItems: 0,
  }
}

/** Converts an original-format layout document into the current contract. Pure and synchronous. */
export function importLegacyLayout(raw: unknown, options: ImportOptions = {}): ImportResult {
  const ctx: NormalizeContext = {
    issues: [],
    stats: emptyStats(),
    seenIds: new Set<string>(),
    options: {
      unsafeUrlPolicy: options.unsafeUrlPolicy ?? 'reject',
      onUnknownWidget: options.onUnknownWidget ?? 'drop',
    },
  }

  const located = locateLayout(raw)
  if (!located) {
    issue(ctx, 'error', 'unrecognised_document', 'root', 'This JSON does not look like a desktop layout.')
    return { ok: false, layout: null, stats: ctx.stats, issues: ctx.issues }
  }

  if (located.pages.length > DESKTOP_LIMITS.maxPages) {
    issue(ctx, 'error', 'too_many_pages', `${located.root}.pages`, `Layout has ${located.pages.length} pages.`)
  }

  const pages: DesktopItem[][] = []
  const dock: DesktopItem[] = []

  if (located.flat) {
    const rawList = located.pages[0] as unknown[]
    const systemApps: DesktopItem[] = []
    const desktopItems: DesktopItem[] = []

    for (let itemIndex = 0; itemIndex < rawList.length; itemIndex++) {
      const item = normalizeItem(rawList[itemIndex], `${located.root}[${itemIndex}]`, 1, ctx, new Set())
      if (!item) continue
      if (item.id.startsWith('app-')) systemApps.push(item)
      else desktopItems.push(item)
    }

    pages.push(desktopItems)
    dock.push(...systemApps)
  } else {
    for (let pageIndex = 0; pageIndex < located.pages.length; pageIndex++) {
      const rawPage = located.pages[pageIndex]
      const path = `${located.root}.pages[${pageIndex}]`

      if (!Array.isArray(rawPage)) {
        issue(ctx, 'error', 'invalid_page', path, 'Page is not an array.')
        pages.push([])
        continue
      }

      const page: DesktopItem[] = []
      const ancestors = new Set<unknown>()
      for (let itemIndex = 0; itemIndex < rawPage.length; itemIndex++) {
        const item = normalizeItem(rawPage[itemIndex], `${path}[${itemIndex}]`, 1, ctx, ancestors)
        if (item) page.push(item)
      }
      pages.push(page)
    }

    for (let dockIndex = 0; dockIndex < located.dock.length; dockIndex++) {
      const item = normalizeItem(located.dock[dockIndex], `${located.root}.dock[${dockIndex}]`, 1, ctx, new Set())
      if (item) dock.push(item)
    }
  }

  if (dock.length > DESKTOP_LIMITS.maxDockItems) {
    issue(ctx, 'error', 'dock_overflow', `${located.root}.dock`, `Dock has ${dock.length} items.`)
  }

  if (ctx.stats.keptItems > DESKTOP_LIMITS.maxItems) {
    issue(ctx, 'error', 'too_many_items', located.root, `Layout has ${ctx.stats.keptItems} items.`)
  }

  if (pages.length === 0) pages.push([])

  ctx.stats.pages = pages.length
  ctx.stats.dockItems = dock.length

  const ok = ctx.issues.every((i) => i.severity !== 'error')

  return {
    ok,
    layout: ok ? { pages, dock } : null,
    stats: ctx.stats,
    issues: ctx.issues,
  }
}

/** Human-readable summary for the import confirmation dialog. */
export function describeImport(result: ImportResult): string {
  const parts: string[] = []
  parts.push(`${result.stats.keptItems} items across ${result.stats.pages} page(s)`)
  if (result.stats.dockItems > 0) parts.push(`${result.stats.dockItems} in the dock`)
  if (result.stats.removedAiItems > 0) parts.push(`${result.stats.removedAiItems} AI widget(s) removed`)
  if (result.stats.repairedUrls > 0) parts.push(`${result.stats.repairedUrls} unsafe link(s) dropped`)
  if (result.stats.clampedNotes > 0) parts.push(`${result.stats.clampedNotes} note(s) shortened`)
  if (result.stats.regeneratedIds > 0) parts.push(`${result.stats.regeneratedIds} id(s) regenerated`)
  return parts.join(', ') + '.'
}

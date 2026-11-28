export type BrowserCapability = 'bookmarks' | 'history' | 'system'

export interface BrowserBookmark {
  id: string
  title: string
  url?: string
  children?: BrowserBookmark[]
}

export interface BrowserHistoryItem {
  id: string
  url?: string
  title?: string
  lastVisitTime?: number
  visitCount?: number
}

export interface ProcessorTime {
  idle: number
  total: number
}

export interface BrowserSystemSnapshot {
  processors: ProcessorTime[]
  capacity: number
  availableCapacity: number
}

type ExtensionPermission = 'bookmarks' | 'history' | 'system.cpu' | 'system.memory'
type PermissionRequest = { permissions: ExtensionPermission[] }

interface PermissionEvent {
  addListener(listener: () => void): void
  removeListener(listener: () => void): void
}

export interface ExtensionBrowserApi {
  runtime?: { id?: string; getManifest?(): { manifest_version: number }; getURL?(path: string): string }
  tabs?: {
    query(query: { active: true; currentWindow: true }): Promise<Array<{ url?: string; title?: string }>>
    create(tab: { url: string }): Promise<unknown>
  }
  permissions?: {
    contains(request: PermissionRequest): Promise<boolean>
    request(request: PermissionRequest): Promise<boolean>
    onAdded: PermissionEvent
    onRemoved: PermissionEvent
  }
  bookmarks?: { getTree(): Promise<BrowserBookmark[]>; remove(id: string): Promise<void> }
  history?: {
    search(query: { text: string; startTime: number; maxResults: number }): Promise<BrowserHistoryItem[]>
    deleteUrl(target: { url: string }): Promise<void>
  }
  system?: {
    cpu?: { getInfo(): Promise<{ processors: Array<{ usage: ProcessorTime }> }> }
    memory?: { getInfo(): Promise<{ capacity: number; availableCapacity: number }> }
  }
}

export interface BrowserPlatform {
  kind: 'web' | 'extension'
  has(capability: BrowserCapability): Promise<boolean>
  request(capability: BrowserCapability): Promise<boolean>
  onPermissionChange(callback: () => void): () => void
  bookmarks(): Promise<BrowserBookmark[]>
  removeBookmark(id: string): Promise<void>
  history(text: string, startTime: number): Promise<BrowserHistoryItem[]>
  removeHistoryUrl(url: string): Promise<void>
  system(): Promise<BrowserSystemSnapshot>
  activeTab(): Promise<{ url?: string; title?: string } | null>
  openCapture(id: string): Promise<void>
}

const permissions: Record<BrowserCapability, ExtensionPermission[]> = {
  bookmarks: ['bookmarks'],
  history: ['history'],
  system: ['system.cpu', 'system.memory'],
}

export function createBrowserPlatform(chrome?: ExtensionBrowserApi): BrowserPlatform {
  const extension = chrome?.runtime?.id && chrome.runtime.getManifest?.().manifest_version === 3
    ? chrome
    : undefined
  const permissionApi = extension?.permissions

  return {
    kind: extension ? 'extension' : 'web',
    has: (capability) => permissionApi?.contains({ permissions: permissions[capability] }) ?? Promise.resolve(false),
    // Call directly from a click handler to keep Chrome's user gesture.
    request: (capability) => permissionApi?.request({ permissions: permissions[capability] }) ?? Promise.resolve(false),
    onPermissionChange(callback) {
      permissionApi?.onAdded.addListener(callback)
      permissionApi?.onRemoved.addListener(callback)
      return () => {
        permissionApi?.onAdded.removeListener(callback)
        permissionApi?.onRemoved.removeListener(callback)
      }
    },
    async bookmarks() {
      if (!extension?.bookmarks) throw new Error('Bookmark access unavailable')
      return extension.bookmarks.getTree()
    },
    async removeBookmark(id) {
      if (!extension?.bookmarks) throw new Error('Bookmark access unavailable')
      await extension.bookmarks.remove(id)
    },
    async history(text, startTime) {
      if (!extension?.history) throw new Error('History access unavailable')
      return extension.history.search({ text, startTime, maxResults: 200 })
    },
    async removeHistoryUrl(url) {
      if (!extension?.history) throw new Error('History access unavailable')
      await extension.history.deleteUrl({ url })
    },
    async system() {
      const system = extension?.system
      if (!system?.cpu || !system.memory) throw new Error('System metrics unavailable')
      const [cpu, memory] = await Promise.all([system.cpu.getInfo(), system.memory.getInfo()])
      return { processors: cpu.processors.map((processor) => processor.usage), ...memory }
    },
    async activeTab() {
      const tabs = extension?.tabs
      return tabs ? (await tabs.query({ active: true, currentWindow: true }))[0] ?? null : null
    },
    async openCapture(id) {
      const runtime = extension?.runtime
      const tabs = extension?.tabs
      if (!runtime?.getURL || !tabs) throw new Error('Extension tab navigation unavailable')
      const url = new URL(runtime.getURL('index.html'))
      url.hash = '/?capture=' + encodeURIComponent(id)
      await tabs.create({ url: url.href })
    },
  }
}

export function browserPlatform(): BrowserPlatform {
  return createBrowserPlatform((globalThis as { chrome?: ExtensionBrowserApi }).chrome)
}

/**
 * 存储命名空间：`服务端 origin + 用户 id`。
 *
 * 原实现使用扁平键（`studio-layout-storage`、`studio-config`），带来两类问题：
 * 1. **账号串数据**：在看过用户 A 数据的浏览器登录用户 B 时，
 *    服务端响应到达前会短暂渲染 A 的桌面。
 * 2. **服务端串数据**：客户端切换到另一服务端时，仍会读取并可能写入旧服务端的缓存。
 * 现在所有记录都位于 `studio:v2:<origin>:<user>:<logicalKey>` 下。
 */

/** 记录所属的服务端与登录用户。 */
export interface StorageScope {
  /** API 服务端的绝对 origin，如 `http://localhost:5000`。 */
  serverOrigin: string
  /** 已登录用户 id；未登录命名空间为 `null`。 */
  userId: string | null
}

/** 仅在布局数据结构迁移时递增。 */
const STORAGE_SCHEMA_VERSION = 2

const KEY_PREFIX = 'studio'
const ANON_SEGMENT = 'anon'

/** 把配置的 API base 规范为纯 origin。 */
export function normalizeServerOrigin(input: string): string {
  const trimmed = (input ?? '').trim()
  if (trimmed === '') return 'unknown-origin'

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`

  try {
    const url = new URL(withScheme)
    return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}`
  } catch {
    // 启动时不因配置拼写错误抛异常：稳定的占位值仍可寻址存储，
    // 错误由健康检查报告。
    return 'unknown-origin'
  }
}

/** 把任意字符串转为可作键名的片段。确定性转换，不可逆。 */
function scopeSegment(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'x'}-${checksum(value)}`
}

/** 稳定、无依赖的小型校验和（FNV-1a 32 位，base36）。 */
function checksum(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/** 构造作用域内逻辑键对应的完整存储键。 */
export function buildStorageKey(logicalKey: string, scope: StorageScope): string {
  const origin = scopeSegment(normalizeServerOrigin(scope.serverOrigin))
  const user = scope.userId === null || scope.userId === '' ? ANON_SEGMENT : scopeSegment(scope.userId)
  return `${KEY_PREFIX}:v${STORAGE_SCHEMA_VERSION}:${origin}:${user}:${logicalKey}`
}

/** 作用域内所有记录共用的前缀，便于枚举与清理。 */
export function scopePrefix(scope: StorageScope): string {
  const origin = scopeSegment(normalizeServerOrigin(scope.serverOrigin))
  const user = scope.userId === null || scope.userId === '' ? ANON_SEGMENT : scopeSegment(scope.userId)
  return `${KEY_PREFIX}:v${STORAGE_SCHEMA_VERSION}:${origin}:${user}:`
}

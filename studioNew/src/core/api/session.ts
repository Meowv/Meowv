/**
 * 内存中的 Bearer token 容器。
 *
 * API 客户端需要同步取 token（fetch 头不能等待），而账号状态在 Pinia store 中、
 * 持久化是异步的。本模块作桥梁：登录/恢复时写入，登出/401 时清除。
 */
let currentToken: string | null = null

export function getSessionToken(): string | null {
  return currentToken
}

export function setSessionToken(token: string | null): void {
  currentToken = token
}

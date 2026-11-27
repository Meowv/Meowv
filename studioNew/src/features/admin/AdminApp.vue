<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ApiError, studioApi } from '@/core/api'

/**
 * Admin dashboard (separate HTML entry).
 *
 * All data comes from the new Studio API (`/api/studio/admin/*`). The token is kept in
 * sessionStorage under `studio:admin-token` and cleared on any 401, so an expired or revoked
 * session never leaves a "signed in" shell behind.
 */

interface AdminUser {
  id: string
  username: string
  email: string
  role: string
  email_verified: boolean
  created_at: string
  revision: number
  session_count: number
}

interface AdminStats {
  user_count: number
  admin_count: number
  verified_count: number
  active_session_count: number
  session_count: number
  layout_count: number
  preference_count: number
  database_bytes: number
  database_note: string
}

const TOKEN_KEY = 'studio:admin-token'

const loading = ref(true)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)
const apiBase = ref('')
const health = ref<{ status: string } | null>(null)
const stats = ref<AdminStats | null>(null)
const users = ref<AdminUser[]>([])
const tab = ref<'overview' | 'users'>('overview')
const username = ref('')
const password = ref('')
const token = ref<string | null>(sessionStorage.getItem(TOKEN_KEY))

const signedIn = computed(() => token.value !== null)

/** Some API methods return `T`, others `{ data: T }`; normalise both. */
function unwrap<T>(response: unknown): T {
  if (response && typeof response === 'object' && 'data' in response) {
    return (response as { data: T }).data
  }
  return response as T
}

function statusOf(error: unknown): number | undefined {
  if (error instanceof ApiError) return (error as { status?: number }).status
  if (typeof error === 'object' && error !== null) return (error as { status?: number }).status
  return undefined
}

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  return fallback
}

/** A 401 immediately discards the local token, matching the main client's onUnauthorized hook. */
function handleError(cause: unknown, fallback: string): void {
  if (statusOf(cause) === 401 || (cause as { code?: string })?.code === 'unauthorized') signOut()
  error.value = messageOf(cause, fallback)
}

function storeToken(value: string): void {
  token.value = value
  sessionStorage.setItem(TOKEN_KEY, value)
}

async function signIn(): Promise<void> {
  error.value = null
  try {
    const result = unwrap<{ token: string; expires_at?: string; user: { role: string } }>(
      await studioApi.auth.login(username.value, password.value),
    )
    if (result.user.role !== 'admin') {
      error.value = '该账号不是管理员。'
      return
    }
    storeToken(result.token)
    password.value = ''
    await load()
  } catch (cause) {
    handleError(cause, '登录失败。')
  }
}

function signOut(): void {
  token.value = null
  sessionStorage.removeItem(TOKEN_KEY)
  stats.value = null
  users.value = []
  error.value = null
  notice.value = null
}

async function load(): Promise<void> {
  if (!signedIn.value) return
  error.value = null
  try {
    const [statsResponse, usersResponse] = await Promise.all([
      studioApi.admin.stats(),
      studioApi.admin.users(),
    ])
    stats.value = unwrap<AdminStats>(statsResponse)
    users.value = unwrap<{ users: AdminUser[] }>(usersResponse).users
  } catch (cause) {
    handleError(cause, '读取后台数据失败。')
  }
}

async function setRole(user: AdminUser, role: string): Promise<void> {
  error.value = null
  notice.value = null
  try {
    await studioApi.admin.setRole(user.id, role)
    notice.value = `${user.username} 的角色已更新为 ${role}。`
    await load()
  } catch (cause) {
    handleError(cause, '更新角色失败。')
  }
}

async function removeUser(user: AdminUser): Promise<void> {
  if (!window.confirm(`确定删除用户 ${user.username}？此操作不可撤销。`)) return
  error.value = null
  notice.value = null
  try {
    await studioApi.admin.deleteUser(user.id)
    notice.value = `${user.username} 已删除。`
    await load()
  } catch (cause) {
    handleError(cause, '删除用户失败。')
  }
}

async function revokeSessions(user: AdminUser): Promise<void> {
  error.value = null
  notice.value = null
  try {
    const response = unwrap<{ revoked: number }>(await studioApi.admin.revokeSessions(user.id))
    notice.value = `已撤销 ${response.revoked} 个会话。`
    await load()
  } catch (cause) {
    handleError(cause, '撤销会话失败。')
  }
}

onMounted(async () => {
  loading.value = true
  apiBase.value = (import.meta.env.VITE_API_URL || '/api/studio').replace(/\/+$/, '')
  try {
    health.value = await studioApi.health()
  } catch {
    // A failed health probe is non-fatal; a signed-in user can still try the admin endpoints.
  }
  if (signedIn.value) await load()
  loading.value = false
})

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
</script>

<template>
  <div class="admin-shell">
    <header class="admin-header">
      <div>
        <h1 class="admin-title">Meowv Studio 管理后台</h1>
        <p class="admin-subtitle">用户、会话与系统状态</p>
      </div>
      <button v-if="signedIn" type="button" class="admin-button admin-button--quiet" @click="signOut">退出</button>
    </header>

    <section class="admin-card" aria-live="polite">
      <div class="admin-row">
        <span class="admin-label">API 地址</span>
        <span class="admin-value">{{ apiBase || '—' }}</span>
      </div>
      <div class="admin-row">
        <span class="admin-label">服务器状态</span>
        <span v-if="loading" class="admin-badge">检查中…</span>
        <span v-else-if="health" class="admin-badge admin-badge--ok">{{ health.status }}</span>
        <span v-else class="admin-badge admin-badge--down">不可用</span>
      </div>
    </section>

    <form v-if="!signedIn" class="admin-card admin-login" @submit.prevent="signIn">
      <h2 class="admin-section-title">管理员登录</h2>
      <label class="admin-field">
        <span>用户名或邮箱</span>
        <input v-model="username" autocomplete="username" required />
      </label>
      <label class="admin-field">
        <span>密码</span>
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>
      <button type="submit" class="admin-button">登录</button>
    </form>

    <template v-else>
      <nav class="admin-tabs">
        <button type="button" :class="{ active: tab === 'overview' }" @click="tab = 'overview'">概览</button>
        <button type="button" :class="{ active: tab === 'users' }" @click="tab = 'users'">用户</button>
      </nav>

      <p v-if="notice" class="admin-notice">{{ notice }}</p>
      <p v-if="error" class="admin-error">{{ error }}</p>

      <section v-if="tab === 'overview'" class="admin-grid">
        <div class="admin-stat"><span>用户</span><strong>{{ stats?.user_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>管理员</span><strong>{{ stats?.admin_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>已验证邮箱</span><strong>{{ stats?.verified_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>活跃会话</span><strong>{{ stats?.active_session_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>布局记录</span><strong>{{ stats?.layout_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>数据库</span><strong>{{ stats ? formatBytes(stats.database_bytes) : '—' }}</strong></div>
        <p class="admin-note">{{ stats?.database_note ?? 'SQLite 单文件数据库，不提供逐表大小。' }}</p>
      </section>

      <section v-else class="admin-card">
        <table class="admin-table">
          <thead>
            <tr><th>用户</th><th>邮箱</th><th>角色</th><th>会话</th><th>操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.id">
              <td>{{ user.username }}</td>
              <td>{{ user.email }}<small v-if="!user.email_verified">未验证</small></td>
              <td>
                <select :value="user.role" @change="setRole(user, ($event.target as HTMLSelectElement).value)">
                  <option value="user">user</option>
                  <option value="pro">pro</option>
                  <option value="admin">admin</option>
                </select>
              </td>
              <td>{{ user.session_count }}</td>
              <td class="admin-actions">
                <button type="button" @click="revokeSessions(user)">撤销会话</button>
                <button type="button" class="danger" @click="removeUser(user)">删除</button>
              </td>
            </tr>
            <tr v-if="users.length === 0"><td colspan="5" class="admin-empty">暂无用户</td></tr>
          </tbody>
        </table>
      </section>
    </template>
  </div>
</template>

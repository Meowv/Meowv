<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ApiError, getApiClient, studioApi } from '@/core/api'
import type { AdminSession, AdminStats, AdminUser, StudioRole } from '@/core/api/types'

/**
 * Admin dashboard (separate HTML entry).
 *
 * All data comes from the new Studio API (`/api/studio/admin/*`). The token is kept in
 * sessionStorage under `studio:admin-token` and cleared on any 401, so an expired or revoked
 * session never leaves a "signed in" shell behind.
 */

const TOKEN_KEY = 'studio:admin-token'

const loading = ref(true)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)
const apiBase = ref('')
const health = ref<{ status: string } | null>(null)
const stats = ref<AdminStats | null>(null)
const users = ref<AdminUser[]>([])
const tab = ref<'overview' | 'users'>('overview')
const sessionUser = ref<AdminUser | null>(null)
const adminSessions = ref<AdminSession[]>([])
const sessionsLoading = ref(false)
const username = ref('')
const password = ref('')
const token = ref<string | null>(sessionStorage.getItem(TOKEN_KEY))

const signedIn = computed(() => token.value !== null)

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  return fallback
}

function clearLocalSession(): void {
  token.value = null
  sessionStorage.removeItem(TOKEN_KEY)
  stats.value = null
  users.value = []
  sessionUser.value = null
  adminSessions.value = []
  sessionsLoading.value = false
  password.value = ''
  error.value = null
  notice.value = null
}

async function handleError(cause: unknown, fallback: string): Promise<void> {
  const message = messageOf(cause, fallback)
  if (cause instanceof ApiError && cause.status === 401) {
    clearLocalSession()
  } else if (cause instanceof ApiError && cause.status === 403) {
    if (token.value) {
      try {
        await studioApi.auth.logout()
      } catch {
        // A forbidden role must still clear the local administrator shell.
      }
    }
    clearLocalSession()
  }
  error.value = message
}

function storeToken(value: string): void {
  token.value = value
  sessionStorage.setItem(TOKEN_KEY, value)
}

async function signIn(): Promise<void> {
  error.value = null
  try {
    const result = await studioApi.auth.login(username.value, password.value)
    if (result.user.role !== 'admin') {
      // Login has already created a server-side session. Revoke it before dropping the local token.
      storeToken(result.token)
      try {
        await studioApi.auth.logout()
      } catch {
        // The local shell must be cleared even when the best-effort revocation fails.
      }
      clearLocalSession()
      error.value = '该账号不是管理员。'
      return
    }
    storeToken(result.token)
    password.value = ''
    await load()
  } catch (cause) {
    await handleError(cause, '登录失败。')
  }
}

async function signOut(): Promise<void> {
  if (token.value) {
    try {
      await studioApi.auth.logout()
    } catch {
      // Expired or revoked sessions must still clear the local shell.
    }
  }
  clearLocalSession()
}

async function load(): Promise<void> {
  if (!signedIn.value) return
  error.value = null
  try {
    const [statsResponse, usersResponse] = await Promise.all([
      studioApi.admin.stats(),
      studioApi.admin.users(),
    ])
    stats.value = statsResponse
    users.value = usersResponse.users
  } catch (cause) {
    await handleError(cause, '读取后台数据失败。')
  }
}

async function setRole(user: AdminUser, role: StudioRole): Promise<void> {
  error.value = null
  notice.value = null
  closeSessions()
  try {
    await studioApi.admin.setRole(user.id, role)
    notice.value = `${user.username} 的角色已更新为 ${role}。`
    await load()
  } catch (cause) {
    await handleError(cause, '更新角色失败。')
  }
}

function onRoleChange(user: AdminUser, event: Event): void {
  const role = (event.target as HTMLSelectElement).value
  if (role === 'user' || role === 'admin') void setRole(user, role)
}

async function removeUser(user: AdminUser): Promise<void> {
  if (!window.confirm(`确定删除用户 ${user.username}？此操作不可撤销。`)) return
  error.value = null
  notice.value = null
  if (sessionUser.value?.id === user.id) closeSessions()
  try {
    await studioApi.admin.deleteUser(user.id)
    notice.value = `${user.username} 已删除。`
    await load()
  } catch (cause) {
    await handleError(cause, '删除用户失败。')
  }
}

async function revokeSessions(user: AdminUser): Promise<void> {
  error.value = null
  notice.value = null
  try {
    const response = await studioApi.admin.revokeSessions(user.id)
    notice.value = `已撤销 ${response.revoked} 个会话。`
    await load()
  } catch (cause) {
    await handleError(cause, '撤销会话失败。')
  }
}

async function showSessions(user: AdminUser): Promise<void> {
  sessionUser.value = user
  adminSessions.value = []
  sessionsLoading.value = true
  error.value = null
  try {
    adminSessions.value = (await studioApi.admin.sessions(user.id, true)).sessions
  } catch (cause) {
    await handleError(cause, '读取用户会话失败。')
  } finally {
    sessionsLoading.value = false
  }
}

function closeSessions(): void {
  sessionUser.value = null
  adminSessions.value = []
  sessionsLoading.value = false
}

onMounted(async () => {
  loading.value = true
  apiBase.value = getApiClient().base
  void studioApi.health().then((result) => { health.value = result }).catch(() => {})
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

    <p v-if="error" class="admin-error" role="alert">{{ error }}</p>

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

      <section v-if="tab === 'overview'" class="admin-grid">
        <div class="admin-stat"><span>用户</span><strong>{{ stats?.user_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>管理员</span><strong>{{ stats?.admin_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>已验证邮箱</span><strong>{{ stats?.verified_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>活跃会话</span><strong>{{ stats?.active_session_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>全部会话</span><strong>{{ stats?.session_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>布局记录</span><strong>{{ stats?.layout_count ?? '—' }}</strong></div>
        <div class="admin-stat"><span>偏好记录</span><strong>{{ stats?.preference_count ?? '—' }}</strong></div>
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
                <select :value="user.role" @change="onRoleChange(user, $event)">
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </td>
              <td>{{ user.session_count }}</td>
              <td class="admin-actions">
                <button type="button" @click="showSessions(user)">查看会话</button>
                <button type="button" @click="revokeSessions(user)">撤销会话</button>
                <button type="button" class="danger" @click="removeUser(user)">删除</button>
              </td>
            </tr>
            <tr v-if="users.length === 0"><td colspan="5" class="admin-empty">暂无用户</td></tr>
          </tbody>
        </table>
      </section>

      <section v-if="tab === 'users' && sessionUser" class="admin-card admin-sessions">
        <div class="admin-sessions-header">
          <h2 class="admin-section-title">{{ sessionUser.username }} 的活跃会话</h2>
          <button type="button" class="admin-button admin-button--quiet" @click="closeSessions">关闭</button>
        </div>
        <p v-if="sessionsLoading" class="admin-note">正在读取会话…</p>
        <table v-else-if="adminSessions.length" class="admin-table">
          <thead>
            <tr><th>设备</th><th>创建时间</th><th>到期时间</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr v-for="session in adminSessions" :key="session.id">
              <td>{{ session.user_agent || '未知设备' }}</td>
              <td>{{ new Date(session.created_at).toLocaleString() }}</td>
              <td>{{ new Date(session.expires_at).toLocaleString() }}</td>
              <td>{{ session.active ? '有效' : '已失效' }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="admin-note">没有活跃会话。</p>
      </section>
    </template>
  </div>
</template>

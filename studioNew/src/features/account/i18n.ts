/**
 * Minimal translation helper for the account route pages.
 *
 * These pages are reached directly from email links (no desktop shell, no `t` prop), so they cannot
 * receive the shell's translator. Keep the small set of keys they render here until a shared i18n
 * module is provided; a missing key falls back to its key so gaps stay visible.
 */

const zh: Record<string, string> = {
  'auth.verifying': '正在验证邮箱…',
  'auth.verified': '邮箱验证成功',
  'auth.verifiedHint': '现在可以使用该账号登录了。',
  'auth.verifyFailed': '操作失败',
  'auth.invalidOrExpiredLink': '链接无效或已过期，请重新发起请求。',
  'auth.backToDesktop': '返回桌面',
  'auth.resetTitle': '设置新密码',
  'auth.newPassword': '新密码',
  'auth.confirmPassword': '确认密码',
  'auth.resetAction': '重置密码',
  'auth.resetDone': '密码已重置，请用新密码登录。',
}

const en: Record<string, string> = {
  'auth.verifying': 'Verifying your email…',
  'auth.verified': 'Email verified',
  'auth.verifiedHint': 'You can now sign in with this account.',
  'auth.verifyFailed': 'Something went wrong',
  'auth.invalidOrExpiredLink': 'This link is invalid or has expired. Please request a new one.',
  'auth.backToDesktop': 'Back to desktop',
  'auth.resetTitle': 'Set a new password',
  'auth.newPassword': 'New password',
  'auth.confirmPassword': 'Confirm password',
  'auth.resetAction': 'Reset password',
  'auth.resetDone': 'Password reset. Please sign in again.',
}

function locale(): 'zh' | 'en' {
  const language = typeof navigator === 'undefined' ? '' : navigator.language.toLowerCase()
  return language.startsWith('zh') ? 'zh' : 'en'
}

export function accountT(key: string, params?: Record<string, string | number>): string {
  const template = (locale() === 'zh' ? zh : en)[key] ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''))
}

import type { AuthCapabilities } from '@/core/api/types'

/**
 * 注册不可用的原因，以 UI 可翻译的稳定错误码表示。
 *
 * 只有服务端要求验证邮箱时才需要邮件：显式关闭验证时，没有 SMTP 也能正常注册，
 * 隐藏表单反而与 API 行为矛盾。
 * 权威来源是 `/auth/config`（`registration_enabled`、`email_verification_required`、
 * `mail_configured`）；构建期开关不能重新启用服务端已关闭的能力。
 */
type RegistrationBlock = 'closed' | 'mail' | null

export function registrationBlock(capabilities: AuthCapabilities | null): RegistrationBlock {
  if (!capabilities) return null
  if (!capabilities.registration_enabled) return 'closed'
  if (capabilities.email_verification_required && !capabilities.mail_configured) return 'mail'
  return null
}

export function registrationAvailable(capabilities: AuthCapabilities | null): boolean {
  return registrationBlock(capabilities) === null
}

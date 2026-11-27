import type { AuthCapabilities } from '@/core/api/types'

/**
 * Why sign-up cannot work, expressed as a stable code the UI can translate.
 *
 * Mail is only required when the server verifies addresses: with verification explicitly disabled,
 * registration works perfectly well without SMTP, and hiding the form would contradict the API.
 * The source of truth is `/auth/config` (`registration_enabled`, `email_verification_required`,
 * `mail_configured`); no build-time flag may re-enable a server-disabled capability.
 */
export type RegistrationBlock = 'closed' | 'mail' | null

export function registrationBlock(capabilities: AuthCapabilities | null): RegistrationBlock {
  if (!capabilities) return null
  if (!capabilities.registration_enabled) return 'closed'
  if (capabilities.email_verification_required && !capabilities.mail_configured) return 'mail'
  return null
}

export function registrationAvailable(capabilities: AuthCapabilities | null): boolean {
  return registrationBlock(capabilities) === null
}

import type { FeatureApp } from '@/contracts/feature'
import { useAuthStore } from './stores/auth'
import { authWindowRect } from '@/shared/windows/geometry'

/**
 * 账号功能：邮箱验证码登录。
 *
 * 个人资料在系统设置中展示。
 */
export const accountFeature: FeatureApp = {
  id: 'account',
  windows: [
    {
      id: 'auth',
      load: () => import('./auth/AuthModal.vue'),
      placement: { initialRect: authWindowRect, compact: true, contentSized: true },
      titleKey: 'auth.loginTab',
      props: (t) => ({ t }),
    },
  ],

}

export { useAuthStore }
export { useAvatarBlobUrl } from './auth/useAvatarBlobUrl'
export { useEmailCode } from './auth/useEmailCode'

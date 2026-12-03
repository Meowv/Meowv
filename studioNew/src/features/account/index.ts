import type { FeatureApp } from '@/contracts/feature'
import { useAuthStore } from './stores/auth'
import { authWindowRect, profileWindowRect } from '@/shared/windows/geometry'

/**
 * 账号功能：邮箱验证码登录与个人资料。
 *
 * 登录与个人资料以窗口形式打开。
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
    {
      id: 'profile',
      load: () => import('./auth/ProfileModal.vue'),
      placement: { initialRect: profileWindowRect, compact: true },
      titleKey: 'profile.title',
      props: (t) => ({ t }),
    },
  ],

}

export { useAuthStore }
export { useAvatarBlobUrl } from './auth/useAvatarBlobUrl'

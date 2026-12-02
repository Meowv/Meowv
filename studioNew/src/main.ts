import { defaultT } from '@/features/desktop/i18n/messages'
import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import App from '@/App.vue'
import { bootstrap } from '@/app/bootstrap'
import { createAppRouter } from '@/router'
import { BOOT_RESULT_KEY } from '@/app/keys'
import '@/shared/styles/index.css'

/**
 * 启动顺序即契约：Pinia 先激活，bootstrap 完成水合后才首次绘制，
 * 最后挂载路由，避免重定向与容器初始化竞争。
 */
async function start(): Promise<void> {
  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  setActivePinia(pinia)

  const boot = await bootstrap()

  app.provide(BOOT_RESULT_KEY, boot)
  const router = createAppRouter()
  app.use(router)
  await router.isReady()

  app.mount('#app')
}

start().catch((error: unknown) => {
  console.error('[studio] bootstrap failed', error)
  const root = document.getElementById('app')
  if (root) {
    root.textContent = defaultT('boot.failed')
  }
})

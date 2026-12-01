import { createApp } from 'vue'
import { ApiClient, resolveApiBaseUrl, setApiClient } from '@/core/api'
import AdminApp from './AdminApp.vue'
import './admin.css'

/**
 * 后台入口。单独构建为 `admin.html`，使面板不进入桌面代码块，
 * 并可部署在更严格的路由规则之后。
 *
 * 该入口刻意不执行桌面 bootstrap：它安装自己的 ApiClient，
 * 直接从 sessionStorage 读取管理 token。`onUnauthorized` 会清除该 token，
 * 保证 401 后界面不会仍显示已登录。
 */
const TOKEN_KEY = 'studio:admin-token'

setApiClient(
  new ApiClient({
    baseUrl: resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location),
    getToken: () => sessionStorage.getItem(TOKEN_KEY),
    onUnauthorized: () => sessionStorage.removeItem(TOKEN_KEY),
  }),
)

createApp(AdminApp).mount('#admin-app')

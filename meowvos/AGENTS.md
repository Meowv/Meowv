# MeowvOS AGENTS

继承 [根 AGENTS.md](../AGENTS.md)。仅记录 MeowvOS 特有的实现约束。

## 架构

- 使用 Vue Composition API、TypeScript、Pinia、现有 Vite 与 pnpm 配置。跨 feature 只经目标 feature 的 `index.ts` 导入，内部使用相对路径；不绕过 `eslint.config.js` 的边界检查。
- `shared` 不得依赖 `app` 或 `features`；`core` 不得依赖 `app`、`features` 或 `shared/ui`。跨层共享类型放 `domain` 或 `contracts`。
- 功能和应用入口以 `src/app/registry.ts`、`src/domain/systemApps.ts` 为准；窗口使用通用宿主，不为单个功能复制窗口、弹层或桌面逻辑。
- 小组件通过显式宿主接口添加条目、更新配置；桌面 store 负责撤销、布局归一化、持久化。布局中的组件类型、尺寸、配置字段及账号作用域属于持久化契约，不随意改动。
- API 路径与信封由 `core/api` 统一管理；翻译在 `i18n` 按职责组织。不要绕过已有 API、同步、存储和账号隔离机制。

## 小组件与 UI

- 新增小组件：在 `src/domain/widget.ts` 登记类型及配置；在 `src/features/widgets/<name>/` 提供卡片、`definition.ts`（声明排序、支持尺寸、默认配置和异步加载器）及所需详情/配置界面；在 `src/features/widgets/registry.ts` 注册该定义；在 `src/i18n/widgets/` 登记文案；补充定向测试。
- 卡片遵循 `WidgetCardProps`，通过 `open-detail` / `open-url` 交给宿主；详情遵循 `WidgetDetailProps`、`WidgetDetailEvents` 和 placement；通用配置使用 schema，专属规则留在 definition，复杂编辑可提供 `configEditor`。预览使用本地样例。
- 保持系统视觉和交互一致：复用已有窗口、菜单、通知、主题及共享 UI；检查浅色/深色、窄屏、焦点、层级、拖拽和撤销。不要引入另一套并行组件体系。
- App 图标走 `AppIcon`，资源与名称集中在 `src/shared/icons/registry/apps.ts` 和 `assets/apps/` 的 256/512 WebP；按 `scripts/build-app-icons.sh` 维护可提取资源，无来源的两档 WebP 直接维护。布局中保存的图标名只认已登记的 App/Ui 图标，其余回落为 `default`（`src/shared/icons/resolve.ts`）；用户为桌面链接自选的 Emoji 或图片 URL 不走该解析。
- 操作图标通过 `UiIcon` 按语义登记 Tabler 图标，默认 `currentColor`、描边 1.75、无投影；菜单 16px、工具栏 18px。系统图形使用 `SystemIcon`，天气使用 `WeatherIcon`，网站图标使用 `SiteIcon.vue`，保留 Emoji/URL 及失败占位逻辑。
- 不提交 `public/data/` 生成的壁纸目录；不上传本地壁纸文件，不混用游客与账号分区。

## 验证

按任务范围执行 `pnpm lint:architecture`、`pnpm test <路径>`、`pnpm typecheck` 和相关格式检查。布局、窗口、菜单、拖拽、同步等变更需验证实际入口、正常与异常路径及既有布局；完整构建、全量测试按根规则处理。

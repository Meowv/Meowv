# StudioNew 协作指南

遵循仓库根目录的 [AGENTS.md](../AGENTS.md)。本文件补充 StudioNew 的实现边界和验证方式。

## 依赖方向

- 功能跨目录协作时，从目标功能的 `index.ts` 导入，只公开调用方实际使用的能力。功能内部使用相对导入。
- `shared` 可以使用 `core`、`domain` 和 `i18n`。禁止导入 `app` 或 `features`。
- `core` 负责网络与存储，可以引用领域数据类型。禁止导入 `app`、`features` 或 `shared/ui`。
- 桌面外壳组合通用窗口宿主与小组件窗口层。小组件通过显式宿主接口添加条目和更新配置，桌面 store 保留撤销、归一化与持久化职责。
- API 路径和线上信封由 `core/api` 管理。布局持久化中的组件类型、尺寸和配置字段是兼容契约。
- 翻译通过 `i18n` 聚合，各词典按用途维护。

## 新增小组件

1. 在 `src/domain/widget.ts` 中登记配置字段和持久化类型。
2. 在 `src/features/widgets/` 新建组件目录，写入卡片和 `definition.ts`。卡片使用 `WidgetCardProps`，交互通过 `open-detail` 或 `open-url` 事件交给宿主。需要详情时使用 `WidgetDetailProps`、`WidgetDetailEvents` 和窗口 placement。
3. 在 `src/features/widgets/registry.ts` 登记定义，填写排序、支持尺寸、默认配置和异步加载器。通过 schema 声明通用配置字段，组件专有规则写在定义中。复杂编辑界面可提供 `configEditor`。
4. 在 `src/i18n/widgets/<组件>.ts` 添加文案并在 `src/i18n/widgets/index.ts` 聚合，补充注册表、卡片预览、配置或详情的定向测试。预览使用本地样例数据。

## 图标

- 桌面、Dock、台前调度和小组件入口使用 `AppIcon`，共用应用资源与名称。新增图标在 `src/shared/icons/registry/apps.ts` 登记，并在 `src/shared/icons/assets/apps/` 提供 `<name>-256.webp` 与 `<name>-512.webp`：有本机应用来源的由 `scripts/build-app-icons.sh` 提取，没有来源的直接提交两档 WebP，仓库内不保留 SVG 运行时图标。旧布局名称和 Emoji 在 `aliases.ts` 解析，布局字段沿用原值。
- 操作图标使用 `UiIcon`，通过 `registry/ui.ts` 按语义登记 Tabler 组件。默认继承 `currentColor`，描边 1.75，无投影。菜单使用 16px，工具栏使用 18px，按钮的点击区域由外层样式负责。
- 窗口交通灯及设置侧栏的系统图形使用 `SystemIcon`。天气卡片用 `WeatherIcon`，探索分类与天气状态的历史映射在 `maps.ts`。
- 网站图标统一走 `shared/site-icons/SiteIcon.vue`。保留用户选择的 Emoji 和图片 URL，加载失败显示字母占位；文件夹预览沿用现有网格。

## 验证

- 执行 `pnpm lint:architecture` 和受影响模块的定向 Vitest。编辑过的文档、脚本和代码执行对应格式或语法检查。
- 调整交互时，验证正常入口、窗口焦点、撤销与既有布局。完整构建和全量端到端验证按根目录约定执行。

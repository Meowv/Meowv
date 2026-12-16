# 文件中心接入指南

阅读接收 PDF、EPUB、TXT、MOBI、AZW3、FB2 和 CBZ，Markdown 接收 MD、MARKDOWN、MDOWN、MKD 和 TXT。桌面首次打开 TXT 时可选择应用并设置默认打开方式。摄像头没有文件关联。详见 [P1 应用迁移](P1_APPS.md)。

流程图关联 `.mmd`、`.mermaid`、`.mermaid.json`，思维导图关联 `.mind`，白板关联 `.excalidraw`。通过思维导图窗口的「导入」可读取 Markdown、TXT 和受支持的 JSON，通过白板窗口的「导入素材库」读取 `.excalidrawlib`。这些入口不改变普通 JSON、MD 或 TXT 的桌面打开方式。自动保存只更新本地文档，写回磁盘需主动保存。详见 [P2 应用迁移](P2_APPS.md)。

## 入口和数据流

- 桌面处于前台时，顶部菜单栏左侧显示「文件」。切换到应用时，该位置显示应用名称。「文件」菜单和应用中心工具栏提供「打开文件…」「最近文件」。系统菜单和文件菜单展开后，鼠标移入或左右方向键可切换，Esc 关闭。桌面右键菜单保持原样。
- 桌面接收系统文件拖放。应用需要接管拖入时，在自己的区域绑定 `@dragover="files.drop"` 和 `@drop="files.drop"`。锁屏、系统编辑、弹窗和内部拖动优先。目录不递归读取。
- 在已注册系统应用的主窗口声明 `FeatureWindow.files`。只有启用的窗口参与匹配。扩展名忽略大小写，最长后缀优先，无后缀才参考 MIME。优先级只影响排列，多个应用可打开时让用户决定。文件内容由应用验证。
- 选择器和拖放得到的文件只在内存传递。单例窗口每次激活都从自己的队列接收文件。多文档窗口用 `instanceId(documentId)` 生成稳定窗口 ID，文档 ID 和会话 ID 分开。会话 ID 不能用于全局查找文件。
- `ScopedStorage` 保存默认打开方式。IndexedDB 按同一服务端和账号分区记录最近 50 次成功打开的文件元数据与可恢复句柄。移除或清空记录不修改磁盘文件。文件和句柄不进入布局、备份或云同步。

## 应用示例

在应用已有的窗口定义中加入以下字段。窗口使用 `floating: true`，通过 `context` 将当前实例的接口传给组件。

```ts
files: {
  extensions: ['.md', '.txt'],
  mimeTypes: ['text/markdown'],
  operations: ['read', 'edit'],
},
context: ({ files, id }) => ({
  props: { files },
  beforeClose: () => confirmDiscardOrSave(id),
}),
```

组件在 setup 中订阅。应用自行实现内容验证、草稿和关闭确认。接收回调应在文档确实打开后才返回，解析失败抛出 `FileFailure('unsupported')`，放弃打开抛出 `FileFailure('cancelled')`。

```ts
import { onUnmounted } from 'vue';
import type { WindowFiles } from '@/contracts/files';
import { FileFailure } from '@/domain/file';

const { files } = defineProps<{ files: WindowFiles }>();
onUnmounted(files.receive(async (session) => {
  const document = await parseDocument(session.file);
  if (session.signal.aborted) throw new FileFailure('cancelled');
  if (!document) throw new FileFailure('unsupported');
  addDocument(session, document);
}));
```

- `files.pick()` 和 `files.recent()` 限定当前应用。`files.open({ file, handle, source: 'app' })` 向当前应用投递，`files.openWith(input)` 允许另选处理器。
- 保留原会话对象，勿复制或序列化。未接收的投递在 60 秒后过期。窗口关闭和账号切换会中止会话。异步解析结束后先检查 `signal.aborted`，组件卸载时释放自有资源。
- 从用户点击事件调用 `files.save(session, blob)`。仅编辑处理器可写回。使用 Web Locks 时在锁内比较文件大小和修改时间，检测到外部更改可取消、另存或明确覆盖。重新读取前先确认是否放弃草稿。`const { file, acceptRevision } = await files.readRevision(session)` 只返回候选快照。解析成功且会话、编辑版本仍有效时，调用 `acceptRevision(() => { tab.text = text; })` 同步替换文档。只有替换成功才更新写入基准，取消或解析失败时直接丢弃快照。
- `files.saveAs(blob, name)` 可独立导出。结果为 `saved` 才表示写入并关闭成功，返回新的文件和句柄。结果为 `download` 只表示已发起下载。失败和取消保留草稿，`beforeClose` 返回 `false` 阻止关闭。错误码见 [文件模型](src/domain/file.ts)，提示文案使用 `files.<code>`。
- 不支持原生选择器时使用普通文件输入框。无法恢复句柄时用户需重新选择，名称或大小不一致时从「打开文件…」单独打开。权限申请只在用户明确操作后触发。

## 定向验证

在 meowvos 目录执行以下命令。

```sh
pnpm typecheck
pnpm lint:architecture
pnpm test src/core/files src/features/file-center src/features/desktop/DesktopShell.keyboard.spec.ts src/app/windows/WindowHost.spec.ts src/features/menu-bar/systemMenu.spec.ts src/features/layout-sync
```

桌面测试用独立的测试后缀覆盖连续投递、关闭重开、锁屏及布局隔离。实际窗口、拖放、权限拒绝与冲突回归见 [P0～P2 验收记录](APP_MIGRATION.md)。

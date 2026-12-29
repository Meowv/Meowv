# Zitie

[meowv.com/zitie](https://meowv.com/zitie/) · 基于 React、TypeScript 和 Vite 的在线字帖生成工具。

可在浏览器中制作 A4 练习纸，支持直接打印或导出为 PDF、PNG。

## 本地开发

在 `zitie/` 目录下执行以下命令。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

本地访问 [localhost:4002/zitie](http://localhost:4002/zitie/)。

## 发布

在仓库根目录执行以下命令。

```bash
./build.sh zitie
./deploy.sh zitie --dry-run
./deploy.sh zitie
```

构建产物位于 `build/zitie/`，独立部署到 `meowv.com/zitie/`。详见[开发与部署](../DEVELOPMENT.md)。

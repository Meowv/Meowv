# Blog

[meowv.com/blog](https://meowv.com/blog/) · 基于 Hexo 7 和 Matery 的个人博客。

站点已定型，日常只维护文章及其资源。

## 内容维护

在 `blog/` 下：

```bash
yarn install --frozen-lockfile
yarn hexo new post "文章标题"
yarn server --port 4001
```

文章位于 [`source/_posts/`](source/_posts/)，Front Matter 参考 [`scaffolds/post.md`](scaffolds/post.md) 及相邻文章；同名资源目录随文章维护。永久链接为 `/:title/`，站点配置见 [`_config.yml`](_config.yml)。首页生成在 `/blog/`，其余页面与资源保持在站点根路径，本地访问 `http://localhost:4001/blog/`。

原博客子域名已停用。维护正文或导航中的站内链接时，主页使用 [`https://meowv.com/blog/`](https://meowv.com/blog/)，文章按各自的永久链接定位，不给所有旧路径统一加上 `/blog/`。历史站点、部署示例和技术版本按文章年代解读。

## 发布

在仓库根目录执行：

```bash
./build.sh blog
./deploy.sh blog --dry-run
./deploy.sh blog
```

Hexo 生成 `blog/public/`，根脚本汇总至 `build/blog/`；部署时叠加到 meowv.com 站点根目录（首页在 `/blog/`）。发布不使用 Hexo deployer，统一走 `build.sh` + `deploy.sh`。详见[开发与部署](../DEVELOPMENT.md)。

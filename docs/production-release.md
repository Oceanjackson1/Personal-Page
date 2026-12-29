# 正式站发布

公开仓库用于写作、本地构建和分支预览。正式站还包含受访问控制的相册。推送 `main` 不会自动切换正式域名。只有通过检查的完整发布包才能用于正式发布。

## 发布文章

1. 用 `vercel inspect` 分别查询主域名和 www 域名。确认二者对应同一个正式部署 ID，找到该 ID 对应的私有归档 `ocean-blog-<deployment-id>.tar.gz`。使用最新线上版本，避免覆盖其他已发布的文章。
2. 在仓库外建立权限为 700 的临时目录，解压可信的完整归档。只复制本次需要的文章、配图或代码变更。保留完整包的相册、页面、配置和已有文章。普通发文沿用已有校验清单。
3. 在发布目录执行以下检查。公开仓库缺少私有数据，单独运行 `npm run build` 仍可在本地预览公开页面。

```sh
node scripts/verify-release.mjs source
npm ci
npm run build
node scripts/verify-release.mjs output
```

4. 将发布目录关联到原 Vercel 项目，用 `vercel deploy --prod --skip-domain --archive=tgz` 构建候选版本。确认状态为 Ready，检查构建日志中 source 和 output 两次校验都已通过。
5. 使用候选版本的专属 URL 检查首页、文章、图片、搜索和 RSS。可用 `vercel curl /posts/special/ --deployment "$CANDIDATE"` 确认相册显示访问入口，未授权请求 `/api/album/entries/01.json` 应返回 401 并禁止缓存。确认正式域名仍指向步骤 1 的部署。
6. 将这个版本的源文件、服务端加密文件和校验清单一起保存为新的私有归档，以候选部署 ID 命名。归档权限用 600，排除本地环境变量、密钥、依赖、Git 和构建产物。
7. 仅对已验证的同一个候选版本执行 `vercel promote "$CANDIDATE"`。重新检查两个正式域名的部署 ID、文章和相册访问限制。

## 保护机制

- Vercel 项目关闭正式域名的自动分配。生产环境下，Ignored Build Step 遇到缺少相册清单的 Git 推送会取消构建。其他分支的预览继续使用普通构建。
- 正式构建在 `npm run build` 前后分别运行 `node scripts/verify-release.mjs source` 和 `node scripts/verify-release.mjs output`。前者核对来源和访问配置，后者核对服务端打包结果、公开目录和相册入口。
- 清单保存在私有发布包的 `album-data/manifest.json`，根据加密文件名和内容计算。仅在有意更新相册时，才从完整的原始相册运行私有发布包中的 `node scripts/prepare-album.mjs` 重新打包。校验失败时恢复完整包，避免用残缺数据重建清单。
- 保持相册、归档、访问口令和本机配置在公开仓库之外。不得把相册复制到 `public/`。不要把部署设置改为跳过生产检查的构建命令。

运行 `node --test tests/verify-release.test.mjs` 可用模拟文件离线验证发布保护。

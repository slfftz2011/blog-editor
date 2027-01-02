# BlogEditor

移动端优先的 Hexo 博客编辑器：纯前端应用（React + TypeScript + Vite），以 PWA 运行，也可打包为 Android APK。直接通过 GitHub REST API 读写你的博客仓库，无需自建后端。

## 主要功能

- **文章编辑**：CodeMirror 6 Markdown 编辑器，支持编辑 / 预览 / 分屏；预览支持 KaTeX 公式与 Mermaid 图表，并经 DOMPurify 消毒。
- **移动端工具栏**：「选择」手势支持单击进入逐字符选择、连点选行 / 全选、长按锁定后向行首 / 行末扩展、独立单击退出。
- **图片管理**：拍照或从相册选图，保存时统一上传；资源库可浏览、复制 Markdown 链接、删除。
- **资源体检**：扫描全站文章的失效图片引用（可跳转修复）与未被引用图片（可勾选批量清理）。
- **安全删除文章**：按完整相对路径精确识别关联图片，多选勾选清理，自动检测共用引用避免误删。
- **多仓库管理**：设置页可保存、切换与移除多个博客仓库；每个仓库的 PAT 独立加密，草稿按仓库命名空间隔离，编辑已有仓库时 PAT 留空即沿用原令牌。
- **草稿与冲突保护**：自动本地草稿（保留 7 天，按仓库隔离）；保存遇 Git 409 冲突时先落草稿，再提供重新加载 / 强制覆盖 / 保留草稿退出。
- **破坏性操作保护**：覆盖仓库前自动创建备份分支并需手动输入仓库名确认。
- **一键建站 / 设置同步**：可从 `_config.yml` 自动补全路径，支持创建 Hexo 仓库与部署工作流。
- **图片加载兜底**：优先博客 Pages 地址 → 直连 GitHub raw → 自动尝试实测可用的代理；可在设置中关闭兜底或配置自定义代理，并一键检测链路可用性。
- **Front-matter 属性编辑**：使用标准 YAML 解析与序列化，支持嵌套字段、多行文本与转义，保留未知自定义字段；YAML 有误时提示且不破坏正文。
- **原子重命名**：通过 Git Data API 在单次提交内完成重命名，避免中途失败留下重复文件，并阻止覆盖已存在的目标文件。
- **Actions 构建状态**：文章列表显示最近一次构建状态与耗时，设置页可查看最近 6 次运行记录（需 PAT 开启 Actions 只读权限）。
- **更新检查**：「关于」页可对比 GitHub Latest Release 并提示升级。

## 权限与隐私

- 使用 **Fine-grained PAT**，令牌按仓库通过 Web Crypto（AES-GCM + PBKDF2 + 设备随机 salt）加密保存在本机，主配置不落明文；「设置 → 退出当前仓库并清除其凭据」可单独清除。
- 日常写作仅需勾选目标仓库的 `Contents` + `Workflow`；一键建站另需 `Administration` + `Pages`；查看 Actions 构建状态需 `Actions`（只读，可选）。建议设置 token 过期时间并限定单仓库。
- 图片默认直连 `raw.githubusercontent.com`。直连失败时才按序尝试内置兜底代理；关闭该开关后完全不请求任何第三方中转。文章中的 Markdown 链接不会被改写为代理地址。

## 开发与测试

```bash
npm install
npm run dev      # 本地开发
npm test         # 核心库单元测试（版本码、图片路径、资源体检、Front-matter、原子重命名、Actions、多仓库）
npm run build    # tsc -b && vite build
```

## 缓存策略

PWA 预缓存应用静态资源；GitHub API 仅缓存 GET 请求且有效期 5 分钟（弱网 5 秒后回退缓存），避免文章列表或 SHA 读到过期数据；Actions 构建记录不缓存以保证实时性。

## Android 构建

`.github/workflows/build-apk.yml` 在推送 `v*` tag 时自动构建签名 APK 并上传到对应 Release。构建前会执行 `scripts/patch-android-signing.mjs` 注入版本号与 versionCode。

版本一致性约定：
- `package.json` 的 `version` 是版本单一真源；打 tag 时 `vite.config.ts` 会校验 tag 与之一致，不一致直接构建失败。
- `scripts/version-code.mjs` 是 Android versionCode 单一真源，前端检查更新与构建脚本共用；阶梯为 `snapshot < alpha < beta < rc < pre < 正式版`。

## 许可

[MIT](./LICENSE)

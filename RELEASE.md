# SideChat 发布清单（2.3.2 首发）

目标：npm 公开包 + GitHub 公开仓库 + `awesome-dsh-plugin` 收录，DSH 用户可从插件市场一键安装。

当前状态（2026-12-01 核查）：

- 本地仓库：`C:\Users\J3S5I3J\Documents\deepseek-harness\PLG-SideChat`，main，干净，无 remote。
- npm：11.9.0，registry=npmjs.org，**未登录**（`npm whoami` → ENEEDAUTH）。
- 裸名 `dsh-side-discussion`：registry 返回 404，**目前未被占用**；`@j3s5i3j/...` 也 404，但 scope 归属需你的 npm 账号确认。
- GitHub：未安装 `gh` CLI；`j3s5i3j` 这个 GitHub 用户不存在（API 404），owner 必须用你真实的 GitHub 账号。
- 市场收录硬门槛：GitHub 仓库**创建满 1 天**、`package.json` 声明 `dsh.bundle`、仓库加 `dsh-plugin` topic、描述属实。

## 0. 三个决定（阻塞后续）

- [ ] **协议**：MIT（推荐，社区 9/12）或 Apache-2.0。
- [ ] **npm 包名**：`dsh-side-discussion`（未占用，最省事）或 `@<你的 npm 用户名>/dsh-side-discussion`（需先拥有该 scope）。
- [ ] **GitHub 仓库**：`<owner>/dsh-side-discussion`，owner 用你真实的 GitHub 账号；同时定下署名（LICENSE 版权行与 `author` 字段）。

## 1. 元数据与 LICENSE（约 30 分钟）

- [ ] 新建 `LICENSE`：MIT 全文，版权行 `Copyright (c) 2026 <署名>`。
- [ ] `package.json` 补字段：
  - `"license": "MIT"`
  - `"author": "<署名>"`
  - `"repository": { "type": "git", "url": "git+https://github.com/<owner>/dsh-side-discussion.git" }`
  - `"homepage": "https://github.com/<owner>/dsh-side-discussion#readme"`
  - `"bugs": { "url": "https://github.com/<owner>/dsh-side-discussion/issues" }`
  - `"keywords": ["dsh", "dsh-plugin", "deepseek-harness", "side-chat", "sidebar"]`
  - `"publishConfig": { "access": "public" }`
  - `"dsh": { "engines": { "dsh": ">=0.2.2-rc.5" }, ... }`（市场用它判断兼容性）
- [ ] 删除 `"private": true`（发布必需；本地 link 安装不依赖它）。
- [ ] `files` 建议去掉 `DESIGN.md`、`PLAN.md`（开发文档留在 git，不进 npm 包，包体更干净）；`CHANGELOG.md`、`README.md`、`docs/`、`cordis.patch.yml`、`locale/`、`icon.svg` 保留。
- [ ] 官方 guide 的 peer 注意事项：`@deepseek-ai/*` 若要声明为 `peerDependencies`，范围必须带显式预发布分支；本插件目前零依赖，可先不声明，靠 `dsh.engines.dsh` 表达兼容性。

## 2. 改名与本地迁移（仅当包名变化）

- [ ] `package.json` 的 `name` 改成新包名。
- [ ] `cordis.patch.yml` 第 3 行 `name: '@local/dsh-side-discussion'` 同步改成新包名（否则 loader 找不到包，插件直接不加载）。
- [ ] `C:\Users\J3S5I3J\.dsh\profiles\desktop\package.json`：`dependencies` 第 7 行与 `dsh.profile.bundles` 里的 `@local/dsh-side-discussion` 同步改名。
- [ ] 重装：`plugin_manager` 先 `remove_bundle` 再 `install_bundle link:C:/Users/J3S5I3J/Documents/deepseek-harness/PLG-SideChat`。
- [ ] 重启/刷新后验证：Host 路由 `POST /side-discussion/api/*` 仍 403、侧边栏按钮出现、`node tools/smoke-client.cjs` 通过。

## 3. 文档（发布面）

- [ ] `README.md` 增加「安装」段：插件市场搜索安装 / `dsh plugin add dsh-side-discussion` / 从仓库 link 安装；注明要求 DSH Desktop 0.2.2-rc.5+。
- [ ] `README.md` 增加 License 段（MIT）。
- [ ] `CHANGELOG.md` 把 2.3.2 标成首个公开版本。
- [ ] 修正 `DESIGN.md:5` 的源机器路径 `D:\DSH\DSH_WorkSpaces\PLG-SideChat`，改成仓库相对描述。
- [ ] `docs/DETAIL.zh.md` 与 `locale/zh.json` 的 meta description 对齐（市场详情页会用到）。
- [ ] 可选：`assets/icon-180.png`（市场卡片只收 GitHub 托管的位图，**SVG 会被拒**；不提供则回退到 GitHub 头像）。
- [ ] 可选：`screenshots.json`（1–8 张仓库内图片路径；不写则市场从 README 自动抽取）。

## 4. 打包与冒烟（发布前必须全绿）

- [ ] 语法检查：`node --check index.js`、`node --check client.js`、`Get-ChildItem tools -Filter *.cjs | ForEach-Object { node --check $_.FullName }`。
- [ ] `node tools/smoke-client.cjs` → `SMOKE OK (activation)`。
- [ ] `npm pack --dry-run` 检查文件清单：不应出现 `dist/`、`.git`、RAR、临时文件。
- [ ] `npm pack` 后 `tar -tzf dsh-side-discussion-2.3.2.tgz` 复核；解压到临时目录 `node -e "import('file:///.../index.js')"` 能加载。
- [ ] `npm publish --dry-run` 复核 name/version/files。
- [ ] 实机走查：新建侧边对话 → 追问（只读）→ Save 成顶层会话 → Forward 勾选回传。

## 5. npm 发布

- [ ] `npm login`（浏览器 2FA；密码/OTP 只能你本人输入，我不代输）。
- [ ] `npm publish --access public`。
- [ ] **以产物为准**：`registry.npmjs.org/<name>` 的 `dist-tags.latest` 必须等于 `2.3.2`，且 `dist.tarball` 能真实下载；新包名首次发布可能先出现 `0.0.0-stage` 占位或 tarball 短暂 404，必要时重发同版本。
- [ ] 国内镜像：`registry.npmmirror.com` 可能滞后；必要时 `curl -X PUT https://registry.npmmirror.com/<name>/sync` 等几分钟。
- [ ] 干净安装验证：在 DSH 插件页用 npm spec 安装（会替换当前 link 安装），确认路由 403、按钮出现；验证后可再切回 link 继续开发。

## 6. GitHub 仓库

- [ ] 新建 public 仓库 `<owner>/dsh-side-discussion`，push `main`，打 tag `v2.3.2`。
- [ ] 仓库添加 topic：`dsh-plugin`（市场 CI 会查）。
- [ ] 可选：创建 Release `v2.3.2`，附 `npm pack` 产物作为 tarball 资产（资产名不带版本号，或链接钉住 tag）。
- [ ] 仓库需创建满 1 天再投稿（CI 自动检查；差几小时就等到第二天）。

## 7. 市场收录（awesome-dsh-plugin）

- [ ] fork `https://github.com/awesome-dsh-plugin/awesome-dsh-plugin`。
- [ ] 新增**一个文件** `data/plugins/<owner>__dsh-side-discussion.yml`：

```yaml
url: https://github.com/<owner>/dsh-side-discussion
name: <owner>/dsh-side-discussion
category: session
description:
  en: A hidden, saveable side chat beside a DSH session, seeded from the session's full conversation.
  zh: '在 DSH 会话旁开一个可隐藏、可保存的侧边对话，继承该会话的完整上下文。'
```

- [ ] 校验：`en` 单行、句号结尾、无营销词；含 `: ` 必须加引号；文件名必须由 `url` 推出。
- [ ] 本地自查（在 registry 仓库里）：`npm ci && node scripts/generate-readme.mjs`。
- [ ] 提 PR，按 `pr-body.md` 模板逐项勾选：一个文件、`dsh.bundle`、仓库满 1 天、category 正确、描述属实、`dsh-plugin` topic。
- [ ] 被 `held: author` 时只改自己那条、同分支推送 + 一条说明评论；不要手工改生成的 README。

## 8. 发布后

- [ ] GitHub Release notes + CHANGELOG 同步。
- [ ] 反馈渠道：把安装说明里的占位“联系方式”换成真实 issue/邮箱。
- [ ] 版本节奏：修 bug → patch，新功能 → minor；CHANGELOG 用中文。
- [ ] 回滚预案：保留桌面 zip、`dsh-plugins` 旧副本；npm 可 `npm deprecate <name>@<version>`。

## 验收标准

- npm：`dist-tags.latest` = 2.3.2 且 tarball 可下载。
- 安装：干净 profile（或插件页 npm 安装）成功，`POST /side-discussion/api/nope` 返回 403，侧边栏按钮出现。
- 市场：条目合并后，卡片能显示描述、版本与安装按钮。

## 风险

- 改名漏改 `cordis.patch.yml` 或 profile bundles → 插件不加载。
- 新包名占位 / 镜像滞后 → 评审时安装失败。
- 仓库未满 1 天 → PR 红叉（gate 会自动重跑，不用重提）。
- 描述夸大或分类离谱 → 被要求修改（分类由维护者直接改，不驳回）。
- 图标用 SVG → 市场不收，回退头像。

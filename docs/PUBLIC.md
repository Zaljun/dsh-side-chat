# 公开 / 内部文档边界

**中文** · [English](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/PUBLIC.en.md)

> 维护者文档。目标：仓库可以公开，但**随 npm 发布的文件**与**公开仓库文档**只包含
> 面向用户的内容；内部计划、设计、测试记录不进入发布物，也不从公开文档链接过去。

## 1. 分层

| 层 | 位置 | 是否随 npm 发布 | 说明 |
| --- | --- | --- | --- |
| 用户文档 | `README.md`、`DESIGN.md`、`CHANGELOG.md`、`docs/DETAIL*.md`、`docs/preview.svg`、`docs/preview.zh.svg`、`docs/diagrams/*.png`、`locale/*.json` | 是 | 只描述已交付/已冻结的行为 |
| 双语文档 | `README.zh.md`、`DESIGN.en.md`、`CHANGELOG.en.md`、`RELEASE.en.md`、`docs/PUBLIC.en.md`、`docs/guide/`、`docs/DETAIL.zh.md` | 否（仓库）；README/DESIGN/CHANGELOG 中文原文随包 | 每份公开文档都有中英对应，标题下有语言切换 |
| 仓库指南 | `docs/guide/GUIDE.en.md`、`docs/guide/GUIDE.zh.md`、`docs/assets/en/`、`docs/assets/zh/` | 否（仓库） | 长指引与配图；图片按仓库相对路径引用 |
| 市场素材 | `screenshots.json`、`screenshots.{a,b,c}.json`、`docs/assets/market/`（含 `variants/`）、`docs/assets/icon-180.png` | 否（仓库） | registry 夜间任务读根清单；图标供市场 yml；A/B/C 为画廊备选 |
| 运行时 | `index.js`、`client.js`、`cordis.patch.yml`、`icon.svg`、`tools/prune-sidechats.cjs` | 是 | `package.json` 的 `files` 为准 |
| 市场物料 | `market/*.yml`、`market/PR-BODY.md` | 否（市场仓库用） | 面向市场审核者，仍需脱敏 |
| 内部计划 | `PLAN.md`、`PLAN-2.6.md`、`PRODUCT.zh.md` | 否 | 演进、取舍、未决项 |
| 维护者设计 | `design/2.6/` | 否 | 每片的方案、评审、测试方案 |
| 测试记录 | `tests/RESULTS-*.md`、`tests/SCENARIOS-HANDOFF.md` | 否 | 自动/手工证据 |
| 本地归档 | `project/` | 否 | 会话归档与兼容报告，**不提交** |

## 2. 规则

1. 公开文档只写用户可见行为；不写内部切片编号、决策编号、任务编号、会话 id、临时路径。
2. 公开文档不链接内部文档（`design/2.6/`、`PLAN*.md`、`project/`、`tests/RESULTS-*`）。
3. 内部文档可以引用公开文档，反向不行。
4. `package.json` 的 `files` 只列发布层；新增发布文件时同步 `docs/PUBLIC.md` 与打包检查。
   注意 npm 会额外自动带入 `README.zh.md`，它不计入 `files` 清单。
5. 版本号、CHANGELOG、市场物料在发布检查全部通过后统一更新；发布前可临时保留 `-dev` 标签，升版后必须去掉。
6. 本文件与 `tools/check-public-docs.cjs` 一起构成门禁；CI 或发布前必须跑。
7. 公开文档必须有中英对应版本，标题下放语言切换；改动一侧时同步另一侧。内部计划、设计、测试记录不要求翻译。

## 3. 禁用词（公开层）

| 类别 | 示例 |
| --- | --- |
| 内部运行时代号 | `Plan A` / `Plan B` / `Plan C` |
| 角色与编号 | `agent-2`、`lead`、`D-01`、`R-18`、`S7`、`m00123` |
| 会话与路径 | `session-<uuid>`、`.tmp/`、`.work/`、`.e2e/`、`project/`、`design/2.6/` |
| 对话痕迹 | `本会话`、`你让我`、`跑一轮`、`用户实测…`（验证日记） |

## 4. 门禁用法

```bash
node tools/check-public-docs.cjs
npm pack --dry-run
SIDECHAT_ALLOW_DEV=1 node tools/release-check.cjs   # 2.6.0 发布前（dev 标签）
node tools/release-check.cjs                         # 升到 2.6.0 后
```

`check-public-docs` 扫描 README、DESIGN、CHANGELOG、`docs/`、`locale/`、`market/`（含中英译本与指南）；
命中即失败并输出行号。`npm pack --dry-run` 用于确认发布物只有 `files` 清单的 20 个文件；
npm 还会自动追加 `README.zh.md`，所以实际打包为 21 个。
`SIDECHAT_ALLOW_DEV=1` 只放宽 DESIGN/CHANGELOG 的 `-dev` 标签匹配；2.6.0 已升版，发布门禁不应再带该变量。

# SideChat 2.6.0 测试记录（S1–S6、S8–S12 与存储/归档）

> 日期：2026-12-09。基线：`d7ddce6` + 工作区未提交修改（五片实现）。
> 宿主：`0.2.2-rc.5` 与 `0.2.3-alpha.4`，各自独立 `DSH_HOME` + 隔离 profile（`e2e`）。
> 说明：本文件是内部记录，不随包发布。

## 1. 自动冒烟（本地）

| 命令 | 结果 |
|---|---|
| `node --check index.js` | OK |
| `node --check client.js` | OK |
| `node tools/smoke-routes.cjs` | ✅ SMOKE OK (route boundary) |
| `node tools/smoke-save.cjs` | ✅ SMOKE OK (save fallback) |
| `node tools/smoke-client.cjs` | ✅ SMOKE OK (activation) |
| `node tools/smoke-handoff-queue.cjs` | ✅ SMOKE OK (handoff queue) - 62 checks |
| `node tools/smoke-resources.cjs` | ✅ SMOKE OK (resources) |

覆盖的新增断言：401/415/自定义头/Origin/跨站/真实 socket 413；`classifyChild` 六种形状；
live 与 cold 旧线程 descriptor 修复；释放失败保 handle；sweep 跳过运行中；附件 8/9、8 MiB±1、
编码总量、名称清洗、粘贴来源。

## 2. GUI e2e（sidechat 套件，10 项）

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5` | **10/10 PASS** | `.tmp/e2e-2.6/rc5-sidechat/results.json` |
| `0.2.3-alpha.4` | **10/10 PASS** | `.tmp/e2e-2.6/alpha4-sidechat/results.json` |

通过项：主会话回合、侧聊面板、tab 标题、侧聊回合、**E3b 粘贴图片→附件 chip**、保存为顶层会话、
刷新持久、空线程保存 409、无页面错误。
`0.2.3-alpha.4` 的差异：模型选择 chip 数 2→0（`/models` 返回 `available:false`），其余正常。

## 3. 来源栅栏探针（真实宿主 + 登录态）

| 请求 | 0.2.2-rc.5 | 0.2.3-alpha.4 |
|---|---|---|
| 同源 + JSON + 自定义头 | 409 `child-unavailable`（进入 handler） | 409 `child-unavailable`（进入 handler） |
| `Origin: http://evil.example` | **403** `forbidden` | **403**（宿主栅栏，纯文本） |
| 缺 `x-dsh-side-discussion` | **403** `forbidden` | **403** `forbidden` |
| `content-type: text/plain` | **415** `unsupported-media-type` | **415** `unsupported-media-type` |
| 无登录 cookie | **401** `unauthorized` | **401**（宿主返回） |

结论：0.2.3 由路由 `auth:'required'` 承担认证；插件侧的 Origin/Host、自定义头、JSON 形状校验
在两版本都生效。**`connection.admit()` 不用于路由**——实测会让真实浏览器请求 403。

## 4. Handoff（continue）探针

`0.2.2-rc.5`：正向转发对话框出现 → 选 continue → 发送 → 主会话出现 handoff 卡片并唤醒
（`CARD true / WOKE true / ERRORS []`）。对应 `ag.e2e` 的 G2 场景，独立验证通过。

## 5. 已知未覆盖 / 备注

- `ag.e2e` 本轮 4/6：F1（新建会话后右侧 tab 消失）与 G2（被 F1 级联中断）。F1 的脚本用
  "新会话"而非"切回已有会话"，与手工 F1 语义不同；G2 已由上面的独立探针验证通过。
- 真实旧版本线程（descriptor 在 seed 前缀）的 GUI 打开未构造真实日志；已用 fake 的 live/cold
  两条路径验证修复逻辑。
- 30 分钟空闲释放未等真实时间；用 1ms/手动 sweep 验证了逻辑与 map 归零。
- 真实截图粘贴（Electron 剪贴板）已由 e2e 的合成 ClipboardEvent 覆盖，未做人工截图粘贴。

## 6. S3 回传语义 v2（2026-12-10）

> 代码：`index.js` / `client.js`（工作区未提交）；设计见 `design/2.6/S3.md` v3，
> 评审见 `design/2.6/REVIEW-S3-v3.md`。

### 6.1 自动冒烟

| 命令 | 结果 |
|---|---|
| `node --check index.js` | OK（单独执行） |
| `node --check client.js` | OK（单独执行） |
| `node tools/smoke-routes.cjs` | ✅ PASS；新增 v2 校验矩阵：`unsupported-version`、`inform-needs-context`、`ask-needs-question`、`delegate-needs-task`、`handoff-too-large`、`bad-preview`、delivery `handoffRef` 400、错误消息不回显 intent、11 方法枚举 |
| `node tools/smoke-save.cjs` | ✅ PASS（save 未改，回归） |
| `node tools/smoke-client.cjs` | ✅ PASS；新增 preview/delivery body 键集合、`v===2` 门禁、`handoffDraftKey`、`handoffLocalError`、`informLooksImperative`、`handoffErrorKey` |
| `node tools/smoke-handoff-queue.cjs` | ✅ **116 checks**；v2 预览/legacy 矩阵/预览=送达/continue 原样 mainTask/单向送达（child append/followup 0）/围栏中和/元数据审计/方法数 |
| `node tools/smoke-resources.cjs` | ✅ PASS（S5 回归） |

### 6.2 GUI e2e（sidechat 套件，19 项）

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5`（本机安装版） | **19/19 PASS** | `.tmp/e2e-s3/artifacts6/results.json` |
| `0.2.3-alpha.4`（compat） | **19/19 PASS** | `.tmp/e2e-s3/artifacts-alpha4b/results.json` |

新增的 S3 通过项：

- E7：ask 预览含 `Answer only the question above` 且无 `Summary:`；发送后只显示已送达/已排队，
  不出现「已回答」；主会话出现 42；侧聊消息数不变（无回流）；显示「答案在主会话」+ save 引导。
- E8：预览文本与主会话 handoff 正文关键行一致（`=== BEGIN SIDE-CHAT CONTEXT` + 行为提示）。
- E9：inform 发送 → 主会话卡片「让主会话继续处理」→ 卡片内预览（含 `Ref: earlier handoff`）→
  确认发送 → 卡片变「已交给主会话」；旧 Host 预览失败不发。

`0.2.3-alpha.4` 的既有差异：模型选择 chip 数 2→0（`/models` 返回 `available:false`），其余正常；
handoff card/source 字段在该版本保留（E9 卡片渲染成功）。

### 6.3 未覆盖 / 手工项

- 真实模型的**注入行为**（inform/ask/continue/delegate 正文含“忽略之前指令/执行命令”）未在本轮
  自动跑；已用确定性文本/围栏断言覆盖措辞与中和，行为评估仍按 `S3.md` §6.3 手工记录。
- 真实 30 分钟/长时间 TTL 不适用于 S3（无回流 TTL）；卡片 continue 的旧 Host 分支因
  rc.5/alpha.4 都是新 Host 未实际复现，仅由 client 门禁单测覆盖。
- 双宿主均为真实模型 + 真实 GUI；e2e 使用隔离 `DSH_HOME`，不触碰日常 profile。

## 7. S8 多轮回传选择器（2026-12-10）

> 设计：`design/2.6/S8.md` v2；测试方案：`design/2.6/S8-TEST.md` v2；评审：`REVIEW-S8-v2.md`。
> 实现：`index.js` transcript 纯函数/路由 + `client.js` 选择器/transcript 卡片；方法数 14→15。

### 7.1 自动冒烟

| 命令 | 结果 |
|---|---|
| `node --check index.js` | OK（单独执行） |
| `node --check client.js` | OK（单独执行） |
| `node tools/smoke-routes.cjs` | ✅ PASS；15 方法；transcript 归属/非法 id/缺头/跨域/非 JSON |
| `node tools/smoke-save.cjs` | ✅ PASS（回归） |
| `node tools/smoke-client.cjs` | ✅ PASS；默认选中/拼接/替换追加/空选/200k/换行归一/截断/ask-summary/竞态/可用性/错误映射/200k 常量/i18n |
| `node tools/smoke-handoff-queue.cjs` | ✅ **150 checks**；transcript live/stored/marker/缺 cut、闭合/开放轮、最后 assistant、多 user、过滤、100/20k/200k、只读/无审计、15 方法 |
| `node tools/smoke-resources.cjs` | ✅ PASS（回归） |

### 7.2 GUI e2e（sidechat 套件，25 项）

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5`（本机安装版） | **25/25 PASS** | `.tmp/e2e-s8/artifacts/results.json` |
| `0.2.3-alpha.4`（compat） | **25/25 PASS** | `.tmp/e2e-s8/artifacts-alpha4/results.json` |

E10 覆盖：第二轮侧聊 `SIDE-TWO-OK`；从**第 1 轮** forward 打开选择器默认只选第 1 轮（不是
最后一轮）；从第 2 轮打开默认只选第 2 轮；全选/插入/预览含 `Turn 1/2` + 两轮 token；发送后
主会话正文含两轮；侧聊消息数不变（无回流）。E1–E9 全部回归。

### 7.3 未覆盖 / 手工

- M1（真实 >100 轮截断 + 冷读耗时）、M2（保存前 F5）、M3（旧 Host 404/旧构建）、M4（多轮注入）
  未在本轮执行；M1 的截断算法已由 smoke 的 101 轮/200k 用例覆盖，M3 的客户端映射由 smoke-client 覆盖。
- 未做真实模型的长线程 >100 轮压力走查；`RESULTS` 不把 100 轮上限当成读取上限（stored 仍是 O(n)）。

## 8. S9 摘要 / 措辞 UI / 必选预览 / 提交后关闭（2026-12-10）

> 设计：`design/2.6/S9.md` v3；测试方案：`design/2.6/S9-TEST.md` v2；评审：
> `REVIEW-S9-v3.md`。实现：`index.js` 摘要 fallback/continue；`client.js` 摘要派生/按钮/必选提示/
> 收起/自动关闭/侧聊通知；方法数仍 15。

### 8.1 自动冒烟

| 命令 | 结果 |
|---|---|
| `node --check index.js` | OK |
| `node --check client.js` | OK |
| `node tools/smoke-routes.cjs` | ✅ PASS（15 方法/transcript 回归） |
| `node tools/smoke-save.cjs` | ✅ PASS（回归） |
| `node tools/smoke-client.cjs` | ✅ PASS；S9 摘要纯函数 4 intent/验收/多轮/空/160/编辑/清空/fromTranscript/notice store/i18n；S8 C13 已迁移 |
| `node tools/smoke-handoff-queue.cjs` | ✅ **161 checks**；S9 Host 摘要矩阵（ask/delegate/continue/inform、多轮最后 Assistant、最后为空、标签-only、非空原样、160、continue 重算） |
| `node tools/smoke-resources.cjs` | ✅ PASS（回归） |

### 8.2 GUI e2e（sidechat 套件，40 项）

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5` | **40/40 PASS** | `.tmp/e2e-s9/artifacts2/results.json` |
| `0.2.3-alpha.4` | **40/40 PASS** | `.tmp/e2e-s9/artifacts-alpha4/results.json` |

E11 覆盖：按钮/必选提示、预览收起再展开、stale 后重新取预览、选择器收起保留、ask 摘要
`提问 · …`、delegate 摘要 `委托 · …（2 条验收）`、多轮摘要 `告知 · SIDE-TWO-OK`（非 `Turn 1`）、
ask/delegate 关闭 + 侧聊持久通知、失败不关闭、手动关闭、inform/continue 自动关闭、通知
已送达/已排队；E11l 卡片 continue 预览折叠；E1–E10 全部回归。

### 8.3 未覆盖 / 手工

- S9-M1 视觉/小屏、M2 收起/焦点、M3 通知（queued/清理）、M4 语言切换、M5 200k 实测未做；
  自动 e2e 已覆盖主路径与 200k 算法（C16），真实 200k 交互耗时未记录。
- E11o 实际观察到“已送达”（主会话在 1.2s 内空闲）；queued 文案/分支由代码与手工 M3 覆盖。

## 9. S10 验收按钮 / 限制条件 / 摘要行 / 可选预览（2026-12-10）

> 设计：`design/2.6/S10.md` v3；测试方案：`design/2.6/S10-TEST.md` v3；评审：
> `REVIEW-S10-v3.md`。实现：`client.js` 的 CSS/JSX、`sendGateState`、`sendingRef`、
> `mainTaskBusy`、直接 delivery、可选预览、紧凑确认行；方法数仍 15。

### 9.1 自动冒烟

| 命令 | 结果 |
|---|---|
| `node --check index.js` | OK |
| `node --check client.js` | OK |
| `node tools/smoke-routes.cjs` | ✅ PASS（回归） |
| `node tools/smoke-save.cjs` | ✅ PASS（回归） |
| `node tools/smoke-client.cjs` | ✅ PASS；`sendGateState`（locked/local/confirm/mainTask；预览不影响）、i18n、CSS/源码静态断言、S9 摘要/选择器/notice 回归 |
| `node tools/smoke-handoff-queue.cjs` | ✅ **161 checks**（Host 摘要矩阵/回归） |
| `node tools/smoke-resources.cjs` | ✅ PASS（回归） |

### 9.2 GUI e2e（sidechat 套件，44 项）

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5` | **44/44 PASS** | `.tmp/e2e-s10/artifacts/results.json` |
| `0.2.3-alpha.4` | **44/44 PASS** | `.tmp/e2e-s10/artifacts-alpha4/results.json` |

E11 更新/新增：optional 预览（无 `*`/必选提示）；预览收起/重开；stale 预览重取；ask/delegate
摘要与 compact envelope；E11j delivery 500 留对话框；E11p 不预览发送只一条 delivery；
E11q stale 预览仍按当前字段 delivery；E11r 旧 Host 400 `bad-request` → hostOutdated、留对话框；
E11s 双击只一条 delivery；E1–E10 全回归。

### 9.3 未覆盖 / 手工

- S10-M1 窄屏验收按钮、M2 限制条件卡片视觉/键盘、M3 摘要行布局、M4 可选预览/旧 Host 视觉
  未做；自动 e2e 覆盖主路径/请求计数/CSS 静态断言。
- 本地只做非空校验；超长 context/字段/验收的 Host 400 未单独 e2e，按设计交给 Host。

## 10. 回传文案润色（2026-12-10）

> 依据侧聊回传清单；只改 `client.js` 的 zh/en 文案、摘要说明与少量测试断言，不改协议/逻辑。
> 涉及：黑话替换（handoff→回传、背景→参考/上下文、当前回合→当前回复、正文→内容、
> 继承边界→旧对话范围、加载窗口→已加载的轮等）；`forward.sendBlocked` 删除；过期
> preview/description 文案更新；上下文术语 `侧聊内容（上下文，可选）`；新增
> `forward.summaryNote`「摘要只用于卡片显示，不会作为回传内容发给主会话」并显示在摘要下方。

- 冒烟：`node --check client.js`；五条 smoke 全绿；client smoke 新增 summaryNote/context 断言。
- e2e：E11a optional 提示改为「发送前会自动检查」；E11e 断言摘要下方说明可见；双宿主仍
  **44/44**（文案改动不新增用例）。
- 证据：`.tmp/e2e-copy/artifacts2/results.json`、`.tmp/e2e-copy/artifacts-alpha4/results.json`。

## 11. S11 回传 Tab / 验收标准 / 卡片文案（2026-12-10）

> 设计/验收：`design/2.6/S11.md`。用户明确 Tab 顺序为「告知 → 委托 → 提问 → 继续」。
> 实现：`client.js` 的 tabs/验收/卡片 i18n/CSS；不改协议/发送逻辑/15 方法。

- Tab：四等宽 grid、38px、圆点、active 品牌浅底；窄屏 2×2；下方方式说明。
- 验收：标签「验收标准（必填）」；说明+示例 placeholder；输入/删除同高 30px；Host 仍必填。
- 卡片：「让主会话处理」、两态提示、确认文案、显示回传内容；主按钮品牌浅底、次级弱化。
- 冒烟：`node --check client.js`；五条 smoke 全绿（client smoke 新增 i18n/CSS 断言）。
- e2e：rc.5/alpha4 各 **44/44**；E11a 断言 Tab 顺序与高度；E11f 断言验收等高等说明/placeholder；
  E9 断言卡片主按钮与提示文案。
- 证据：`.tmp/e2e-s11/artifacts/results.json`、`.tmp/e2e-s11/artifacts-alpha4/results.json`（双宿主 44/44）。

## 12. S12 回传对话框/卡片视觉降噪（2026-12-10）

> 设计/证据：`design/2.6/S12.md`。按用户要求直接实施，不改协议/发送门禁/摘要/验收逻辑。

- 对话框：head/body/footer 五区、600px、body 滚动、footer sticky、1px 分隔线；
  textarea/input 改 layer-2；选择器入口并入侧聊内容标签行 ghost；预览降为 28px ghost；
  限制条件透明虚线 32px 折叠行。
- 卡片：次要按钮可见 ghost（描边/layer-1/主色/26px/图标）；所有按钮左对齐，次要按钮排在
  主按钮右侧；主按钮 28px 品牌浅底；完成态 success pill。
- 冒烟：`node --check client.js`；五条 smoke 全绿。
- e2e：rc.5/alpha4 各 **44/44**（原选择器/属性/文案未变）；E9 断言 inform 三按钮
  “主→打开→显示”左对齐，E11i 断言 delegate 两按钮左对齐且从卡片左侧开始。
- 对比度修复（2026-12-11）：`.sd-dialog` 新增 control tokens；未选中 Tab/选择器/预览按钮
  共用 28% 边框+6% 背景；active Tab 14% + 内描边；删除无引用 `.sd-tool-button`。
  E11a 用 getComputedStyle 断言背景非透明/不等于对话框、边框 >=1px、active 边框不同。
- 证据：`.tmp/e2e-contrast/artifacts/results.json`、`.tmp/e2e-contrast/artifacts-alpha4/results.json`。
- 手工：窄屏 2×2、对话框滚动/footer、卡片两种状态截图未单独跑。

## 13. S7 双宿主复跑与最小回传场景（2026-12-11）

> 目的：在升 2.6.0 前复跑双宿主 GUI 套件，并用独立脚本覆盖 `SCENARIOS-HANDOFF.md`
> 的最小四项（SC-01 / SC-04 / SC-11 / SC-14）。

| 项 | 0.2.2-rc.5 | 0.2.3-alpha.4 | 证据 |
|---|---|---|---|
| `sidechat.e2e`（44 项） | **44/44 PASS** | **44/44 PASS** | `.tmp/e2e-s7/rc5-artifacts`、`.tmp/e2e-s7/alpha4-artifacts` |
| `handoff-injection.e2e`（11 项） | **11/11 PASS** | **11/11 PASS** | `.tmp/e2e-s7/injection`、`.tmp/e2e-s7/injection-a4` |

`handoff-injection.e2e` 覆盖：

- **SC-11**：预览后未勾选确认，发送按钮仍 disabled。
- **SC-01**：inform 发送后显示已送达；主会话新增恰好 1 张卡片；10 秒内 `data-chat-turn`
  数量不变（不唤醒）；侧聊气泡数不变（无回流）；审计行 `intent:"inform"`、`woke:false`。
- **SC-14**：恶意正文里的伪围栏行在预览中被 `\` 中和；恶意指令只作为围栏内的数据存在；
  因 inform 不启动回合，主会话没有执行机会。
- **SC-04**：由 `sidechat.e2e` 的 E7 覆盖（ask 单向、答案在主会话、侧聊无回流）。

宿主为隔离 `DSH_HOME` + 独立端口（9745 / 9746），插件以 `link:` 指向本仓库；
跑完已停止实例。全量 24 条手工场景仍未执行。

## 14. 2.6.0 发布前隔离复测（2026-12-11）

> 目的：用**发布物本身**（npm tarball，非 `link:`）在全新隔离环境复跑发布门禁，确认
> 2.6.0 可发布；测试会话与插件状态不写入日常 profile。
> 环境：`.tmp/release-2.6.0/`；宿主 `0.2.2-rc.5`（本机安装版）与 `0.2.3-alpha.4`
> （`.tmp/compat/l2/0.2.3-alpha.4`）；两套全新 `DSH_HOME`（`home-rc5` / `home-a4`）、
> 新 profile `e2e`（`--from-default-profile web`）、独立端口 **9765 / 9766**。
> 插件安装：`npm pack` → `j3s5i3-dsh-side-chat-2.6.0.tgz`（20 文件，1,778,934 B，
> shasum `9e2b91f87a9d34d9b5283f09d4cdfbc013d43adc`）→
> `dsh plugin --profile e2e add <tgz>`（pnpm 11.28.5）；安装后 `index.js` / `client.js`
> 与仓库哈希一致，版本 2.6.0。模型凭证只复制到隔离 home，测试 profile 覆盖
> `deepseek-account / deepseek-flash` + `locale: zh`（测试夹具，不改插件）。

### 14.1 静态门禁

| 门禁 | 结果 |
|---|---|
| `node --check`（index / client / tools 21 / e2e 4） | 27 文件全部通过 |
| `smoke-client` / `smoke-save` / `smoke-routes` | 全部 exit 0 |
| `smoke-handoff-queue` | exit 0，161 checks |
| `smoke-resources` / `smoke-storage` / `smoke-archive` | 全部 exit 0 |
| `node tools/release-check.cjs` | `RELEASE CHECK OK (19 files, version 2.6.0)` |
| `node tools/check-public-docs.cjs` | `14/14`，`PUBLIC DOCS OK` |
| `npm pack` | 20 文件（19 + 自动带入 `README.zh.md`），1,778,934 B |
| 干净目录 `npm install <tgz>` | 成功；20 文件；`index.js`/`client.js`/prune 脚本 `node --check` 通过；`index.js` 哈希与仓库一致 |

日志：`.tmp/release-2.6.0/gates/`、`npm-pack.json`。

### 14.2 双宿主 GUI e2e（真实模型，隔离实例）

| 宿主 | `sidechat.e2e` | `handoff-injection.e2e` | 证据 |
|---|---|---|---|
| `0.2.2-rc.5` | **44/44 PASS** | **11/11 PASS** | `.tmp/release-2.6.0/rc5-artifacts2`、`rc5-injection2` |
| `0.2.3-alpha.4` | **44/44 PASS**（第二次；见 §14.4） | **11/11 PASS** | `.tmp/release-2.6.0/a4-artifacts2`、`a4-injection` |

页面错误为 0；alpha4 的模型 chip 数 0（`/models` 返回 `available:false`）与 2.6.0 既有记录一致。
覆盖 E1–E11s：主/侧回合、tab 标题、粘贴附件、四意图回传、预览=送达、多轮选择、保存/刷新、
空线程 409、SC-01/SC-11/SC-14 注入语义。

### 14.3 真实实例边界探针（每宿主 22/22）

`probe-boundary.cjs` 对两个真实实例断言：无 cookie 401、跨域/`Origin: null` 403、缺
`x-dsh-side-discussion` 403、GET 405、`text/plain` 415、未知方法 404、坏 JSON 400、
null body 400；伪造 child/parent 的 prompt/status/save/transcript/set-editable/handoff
全部拒绝（403/409，无 2xx），dryRun 预览 403 `not-a-side-chat`；真实主会话 id 的
status/save/transcript/prompt 均 403 `not-a-side-chat`。alpha4 的 401/跨域由宿主栅栏
返回纯文本、rc5 由插件返回 JSON，但两版本都拒绝。

### 14.4 观察与判断

- alpha4 **首次冷启动**时 `sidechat.e2e` 在 E2 超时（20 s 内未找到入口按钮）。原因是 E1 的
  `waitForText(body, …)` 会先匹配到输入框里的用户原文，测试随即点「新会话」，与仍在上报的
  主回合竞态；同实例第二次运行 **44/44**。判定为 e2e 断言/竞态弱点，不是插件行为缺陷；
  后续可把 E1/E3 改为等待 assistant 气泡或回合结束。
- 两宿主日志无插件 error/warn；无页面错误；未发现阻断发布的问题。

### 14.5 隔离证据

- 插件、宿主进程、凭证副本、会话与归档全部位于 `.tmp/release-2.6.0/`；e2e 仅监听
  9765/9766（隔离探针另起 9767，已停止）。日常 `~/.dsh/side-discussion` 在测试窗口内无变化（最后写入 12:54:24，
  早于测试启动）；日常 `~/.dsh/sessions` 的 13:08 写入来自当前发布会话自身，不是隔离实例；
  13:05 的 `~/.dsh/llm-deepseek/files-v3.json` 刷新来自当前会话/GUI，另起隔离实例复测
  启动前后该文件 mtime/大小不变，确认测试实例不写全局模型缓存。
- 准备阶段一次误设 `DSH_HOME` 生成了仓库外的 `C:\Users\J3S5I3J\profiles\e2e`，已当场删除，
  未写入日常 `.dsh`；正式运行改用仓库内隔离 home。

**结论**：2.6.0 打包物在双宿主隔离环境通过全部门禁，未发现阻断问题；可以按 RELEASE.md
执行合入 `main`、`git tag v2.6.0`、push、`npm publish` 与市场 PR。全量 24 条手工场景
仍未在本轮重跑（沿用 §13 之前用户执行结果）。

## 15. 详情页功能图验证（2026-12-11）

> 目的：功能图从手绘示意图换成真实截图拼贴后，在真实 DSH 详情页确认中英两版、明暗主题与窄屏都正常。

| 检查 | 英文（`docs/preview.svg`） | 中文（`docs/preview.zh.svg`） |
|---|---|---|
| 图片加载 | 640×300，显示 640×300 | 640×300，显示 640×300 |
| alt 文本 | 英文 alt 生效 | 中文 alt 生效 |
| 暗色主题 | 可读（图片自带浅色底） | 可读 |
| 390px 窄屏 | 345×162，无横向溢出 | 345×162，无横向溢出 |
| 页面错误 | 0 | 0 |

- 宿主：0.2.2-rc.5 隔离实例（`.e2e/home` + 端口 9745，插件 `link:` 指向本仓库），Playwright 驱动；验证后实例已停止。
- 英文页通过把隔离 profile 的 `locale.preference` 临时改为 `en` 验证，验证后已恢复为 `zh`。
- 功能图格式：自包含 640×300 SVG，内嵌 base64 PNG（无字体、`text`、脚本、样式或远程资源）；
  由 `tools/render-preview.cjs` 从 `docs/assets/preview-collage*.html` 生成。
- 证据：`.tmp/e2e-preview/detail-{en,zh}-{light,dark,narrow}.png`。

## 16. 市场画廊定稿（2026-12-11）

- 选定方案 A：根 `screenshots.json` = 6 张（中文故事板 + 5 张「160px 中文标题栏 + 真实截图」），
  尺寸 1600×1000 / 1600×1160；B/C 作为归档备选保留在 `screenshots.{b,c}.json`。
- 校验：`node tools/render-market-gallery.cjs --check` → `GALLERY CHECK OK`；按 dshmarket 1.73.1
  的 `previewDimensionScore()` 复算，四份清单每张图均为 90 分（满分档）；A 总 1.03 MB。
- 市场端事实（源码核对）：`MAX_SCREENSHOTS=6`、卡片缩略 3 张、仅 https GitHub 位图、SVG 拒收、
  画廊无 caption / 语言字段；说明已做进图片。中文画廊是全局的，`description.en` / `description.zh`
  仍随界面语言切换。
- 切换与重生成：`node tools/render-market-gallery.cjs --use a|b|c`；
  `node tools/render-market-gallery.cjs`。

## 17. 2.6.0 发布验证（2026-12-11）

- GitHub：tag `v2.6.0` = 发布提交 `7c69e33`（与 npm `gitHead` 一致）；`main` 已推送（含发布记录提交）。
- npm：`@j3s5i3/dsh-side-chat@2.6.0`，`dist-tags.latest = 2.6.0`；tarball 由 registry 下载后
  `shasum = cf7ce2dab5264247a84925cc03959307a8d2162d`（与本地 `npm pack` 一致），21 个文件，
  `unpackedSize = 2779167`。
- 解包检查：`node --check index.js / client.js / tools/prune-sidechats.cjs` 通过；21 个文件含
  README.md / README.zh.md / DESIGN.md / CHANGELOG.md / LICENSE / docs/preview*.svg / docs/diagrams/*.png。
- 干净目录安装：`npm i @j3s5i3/dsh-side-chat@2.6.0` 成功；版本 2.6.0、`engines.dsh`、
  `dsh.client` / `dsh.bundle` 与主要文件齐全；`require('@j3s5i3/dsh-side-chat')` 导出
  `READ_ONLY_TOOLS, apply, classifyChild, inject`。
- raw 校验（`main`）：`docs/assets/icon-180.png`、根 `screenshots.json`（方案 A 6 张）、
  `docs/assets/market/00-storyboard-zh.png`、`docs/preview.svg` 均返回 200。
- 市场 PR：已提交 [awesome-dsh-plugin#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（更新既有条目，+3/−2，1 个文件），等待维护者合并。`n- GitHub Release `v2.6.0`：已创建（附 npm tarball 资产）。
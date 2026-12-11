# 2.6 实施状态（S5 v6 + 存储专项 + 增量归档已完成）

> 更新：2026-12-11。S5 v6、存储专项、增量归档/启动回收均设计 PASS、测试方案 PASS、实现完成；
> 七个 smoke + 双宿主 e2e + 全量 24 条手工场景通过。
> 代码已提交到 `feat/2.6.0`（4fdf019 起）；`design/`、`tests/RESULTS-*.md` 在仓库内保留。

## 完成情况

| 切片 | 状态 | 证据 |
|---|---|---|
| 方案 + 评审 | 完成 | `design/2.6/S1/S2/S4/S5/S6 v2`、`REVIEW.md` |
| S1 兼容 + 来源校验 | 完成 | `RESULTS-2.6.0.md` §1/§3；双宿主 10/10 |
| S2 descriptor 修复 | 完成 | §1；live/cold 修复单测；真实旧日志未构造 |
| S4 allowlist + 文案 | 完成 | §1；ag B1 通过（新文案） |
| S5 | v6 已实现并通过自动测试 | `tests/RESULTS-S5-v6.md`；设计/测试方案见 `REVIEW.md` §9/§10 |
| S5 存储专项 | v4 已实现并通过自动测试 | `tests/RESULTS-S5-STORAGE.md`；`REVIEW-S5-STORAGE.md` |
| S5 增量归档 / 启动回收 | v6 已实现并通过自动测试 | `tests/RESULTS-S5-ARCHIVE.md`；`REVIEW-S5-ARCHIVE.md` |
| S6 粘贴附件 | 完成 | e2e E3b 双宿主通过 |

## 最终测试

- 七个 smoke 全绿（含 `smoke-archive`）；`node --check` 通过。
- `0.2.2-rc.5` / `0.2.3-alpha.4` GUI e2e 各 **44/44**（S12 最终套件；早期切片为 19/19 → 25/25 → 40/40）。
- 2026-12-11 S7 复跑：双宿主 `sidechat.e2e` 各 **44/44**；新增
  `handoff-injection.e2e` 各 **11/11**（SC-01 / SC-11 / SC-14；SC-04 由 E7 覆盖）。
- 2026-12-11 用户执行 `SCENARIOS-HANDOFF` 全量 **24 条**，未发现问题。
- 真实 e2e profile 重启验证：pendingDelete 日志 → 0，archive 保留（13/11 条）。
- 来源栅栏探针：跨域 403、缺头 403、非 JSON 415、匿名 401。
- handoff continue 独立探针：卡片 + 唤醒通过。
- `engines.dsh` 已改为 `>=0.2.2-rc.2 <0.3.0-0`。

## 后续

- 发布相关（tag、push、npm publish、市场 PR）属于发布动作，尚未执行。
- `ag.e2e` F1/G2 备注见 RESULTS §5。

## S5 v6（2026-12-10，已实现）

- 状态：**设计复审 PASS、测试方案审核 PASS、实现完成；smoke + e2e 通过**。
- 实现：lifecycle（open/released/closing/closed）、presence 仲裁、close 超时/重试、
  status、身份缓存、保存 branchSessionId/关闭源、父会话归档清理；客户端持久行/启动核对/
  关闭上报/保存关源；删除 30 分钟空闲释放。
- 证据：`tests/RESULTS-S5-v6.md`；e2e 0.2.2-rc.5 / 0.2.3-alpha.4 各 19/19。
- 未覆盖：T37–T51 的部分 L2/manual 项（真实 5s 超时、崩溃内存残留、旧客户端双宿主、
  非当前 tab 关闭失败）仍按 manual/L2 记录。

## S5 存储专项（2026-12-10，已实现）

- 状态：**设计 v4 PASS、测试方案 PASS、实现完成；smoke + 双宿主 e2e 通过**。
- 实现：插件自有 closed 登记 `<DSH_HOME>/side-discussion/state.json`（单一写者队列、
  启动回灌 Closed/savedAs、统一 markClosed、runtime marker）；离线
  `tools/prune-sidechats.cjs`（dry-run/apply/backup/restore/import/mark-closed-all、
  live marker 硬拒、哈希 manifest、saved 源保护）；`package.json` bin/files、README。
- 证据：`tests/RESULTS-S5-STORAGE.md`、`REVIEW-S5-STORAGE.md`；`smoke-storage` 全绿。
- 未覆盖：真实 profile 的 apply（本轮只读 import/dry-run）；真实收益/L2。

## S5 增量归档 / 启动回收（2026-12-10，已实现）

- 状态：**设计 v6 PASS、测试方案 PASS、实现完成；smoke + 双宿主 e2e 通过**。
- 实现：close 异步归档 own events + transcript；savedAs 可读跳过归档、不可读归档 own 不删；
  下一次正常启动 pre-web 删已归档 closed 侧的宿主日志+projcache；启动异步归档 pending/failed/stale、
  v4 旧行归一、未登记旧侧聊只 adopted 归档不自动删；archive-list/search/read/delete routes；
  客户端 archive tab + 启动 sessions.refresh；CLI 跳过 archive-managed 行。
- 证据：`tests/RESULTS-S5-ARCHIVE.md`、`REVIEW-S5-ARCHIVE.md`；`smoke-archive` 全绿。
- 未覆盖：archive tab 完整 UI e2e（client 注册 + HTTP route 已覆盖）；真实 profile 未执行删除。
- 归档标题 bugfix（2026-12-10）：新归档优先 last `session/title`；旧通用 meta 路由 fallback +
  启动迁移回填；`smoke-archive` A5/A6 通过；真实归档副本 5 条验证通过。

## S3（回传语义 v2）

- 状态：**v3 方案已复核 PASS；实现完成，自动测试通过（2026-12-10）**。
  设计 `S3.md`、评审 `REVIEW-S3-v3.md`、证据 `tests/RESULTS-2.6.0.md` §6。
- 范围：H-01..H-06、H-08、H-09；**H-07（响应回流）不做**；H-10 不在本片。
- 实现：`index.js` 的 v2 解析/单一渲染/dryRun（owner 校验、无会话副作用、元数据审计）/
  `handoffContinue` v2/mainTask 原样；`client.js` 四意图对话框、预览门禁、按意图确认、
  卡片 continue 两步预览；方法数保持 11。
- 测试：五条 smoke 全绿（handoff-queue 116 checks）；rc.5 与 alpha.4 GUI e2e 各 **19/19**。
- 未覆盖：真实模型注入行为手工评估（措辞/围栏已自动断言）；旧 Host 卡片 continue 分支
  仅由 client 门禁单测覆盖。

## S8（多轮回传选择器）

- 状态：**设计 v2 + 测试方案 v2 复核 PASS；实现完成，smoke + 双宿主 e2e 通过（2026-12-10）**。
  设计 `S8.md`、测试 `S8-TEST.md`、评审 `REVIEW-S8-v2.md`、证据 `tests/RESULTS-2.6.0.md` §7。
- 定位：S3 深化；只把多轮对话组装成 `payload.context`，不改 handoff schema、意图字段、
  单向语义；选择器入口在转发对话框，不挂每条消息。
- 实现：`index.js` 只读 `transcript`（第 15 个方法；cut fail-closed、闭合轮、尾部 100/20k/200k、
  不冷恢复/不审计）；`client.js` 选择器/卡片/默认精确 turn/替换追加/截断/错误映射/i18n。
- 测试：五条 smoke 全绿（handoff-queue **150 checks**；S9 后同一 smoke 为 **161**）；
  rc.5 与 alpha.4 GUI e2e 各 **25/25**（S9 后同一套件为 **40/40**）。
- 未覆盖：M1 真实 >100 轮冷读耗时、M2 保存前 F5、M3 旧 Host 构建、M4 多轮注入。

## S9（摘要 / 措辞 UI / 必选预览 / 提交后关闭）

- 状态：**设计 v3 + 测试方案 v2 三份复核 PASS；实现完成，smoke + 双宿主 e2e 通过（2026-12-10）**。
  设计 `S9.md`、测试 `S9-TEST.md`、评审 `REVIEW-S9-v3.md`、证据 `tests/RESULTS-2.6.0.md` §8。
- 摘要：`类别 · 内容`（告知/提问/委托/继续）；多轮取最后 Assistant（空则最后 User 块首行）；
  continue 用 mainTask 重算；用户可改/恢复自动；Host 空摘要 fallback 按 intent。
- 措辞/UI：「约束」→「限制条件」+帮助；两个按钮原位升级为 `sd-tool-button`（含 `*`）；
  必选提示；选择器/预览面板可收起；预览 stale 会重新取预览；预览面板显示卡片摘要。
- 关闭/通知：任意 intent 成功后 1.2s 关闭对话框；侧聊 composer 持久通知（已送达/已排队 +
  回答在主会话 + 关闭）；卡片 continue 发送后预览折叠。
- 测试：`smoke-handoff-queue` **161 checks**；rc.5 与 alpha.4 GUI e2e 各 **40/40**（E11a–E11o）。
- 未覆盖：M1 视觉/小屏、M2 收起/焦点、M3 通知（queued/清理）、M4 语言切换、M5 200k 实测。

## S10（验收按钮 / 限制条件 / 摘要行 / 可选预览）

- 状态：**设计 v3 + 测试方案 v3 三份复核 PASS；实现完成，smoke + 双宿主 e2e 通过（2026-12-10）**。
  设计 `S10.md`、测试 `S10-TEST.md`、评审 `REVIEW-S10-v3.md`、证据 `tests/RESULTS-2.6.0.md` §9。
- UI：验收“删除”nowrap/flex none；限制条件轻卡片+箭头+可选 chip；摘要标签+hint 同行；
  两个工具按钮保留原位、可选预览（无 `*`/必选提示）。
- 发送：`sendGateState`（local/confirm/locked/mainTaskBusy）；send 直接 delivery（Host 校验，
  不额外 dryRun）；`sendingRef` 防双击；ask/delegate 紧凑确认行；旧 Host 400 留对话框。
- 测试：`smoke-handoff-queue` **161 checks**；rc.5 与 alpha.4 GUI e2e 各 **44/44**（E11p–s）。
- 文案润色（2026-12-10）：回传/handoff、背景/参考/上下文、当前回合/当前回复、正文/内容等
  按侧聊清单替换；`forward.sendBlocked` 删除；`forward.description`/preview 文案更新；
  新增 `forward.summaryNote`（摘要只用于卡片显示，不会作为回传内容）并显示在摘要下方；
  双宿主 e2e 仍 44/44。
- 未覆盖：M1 窄屏验收、M2 限制条件视觉/键盘、M3 摘要行布局、M4 可选预览/旧 Host 视觉。

## S11（回传 Tab / 验收标准 / 卡片文案）

- 状态：**按用户要求直接实施；代码 + 文档完成，smoke + 双宿主 e2e 通过（2026-12-10）**。
  设计/验收：`S11.md`；证据 `tests/RESULTS-2.6.0.md` §11。
- Tab：顺序「告知 → 委托 → 提问 → 继续」；四等宽 38px/圆点/active 品牌浅底，窄屏 2×2；
  Tab 下方显示当前方式说明。
- 验收：保留必填；标签「验收标准（必填）」；说明+示例 placeholder；输入/删除同高 30px。
- 卡片：主按钮「让主会话处理」；提示两态（不点=上下文/点击=立即处理）；显示回传内容；
  主按钮品牌浅底、次级链接弱化。
- 测试：五条 smoke 全绿；rc.5/alpha.4 e2e 各 **44/44**（E11a Tab 顺序/高度、E11f 验收
  等高等说明、E9 卡片文案）。

## S12（回传对话框/卡片视觉降噪）

- 状态：**按用户要求直接实施；代码 + 文档完成，smoke + 双宿主 e2e 通过（2026-12-10）**。
  设计/证据：`S12.md`；证据 `tests/RESULTS-2.6.0.md` §12。
- 对话框：5 区（head/body/footer 分区 + 1px 分隔线）、600px、body 滚动、footer sticky；
  textarea/input 改 layer-2；选择器入口并入侧聊内容标签行 ghost；预览降级 ghost；
  限制条件改透明虚线折叠行。
- 卡片：次要按钮改可见 ghost（描边/layer-1/主色/26px/图标）并靠右；主按钮 28px 品牌浅底；
  完成态 success pill。
- 测试：五条 smoke 全绿；rc.5/alpha4 e2e 各 **44/44**（原有选择器/属性未变）。
- 对比度修复（2026-12-11）：`.sd-dialog` control tokens；未选中 Tab/选择器/预览按钮可见
  边框+浅底；active Tab 品牌底+内描边；删除无引用 `.sd-tool-button`；E11a 计算样式断言。

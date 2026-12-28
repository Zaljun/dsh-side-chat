# Side chat 产品说明文档

> 适用版本：**2.7.2**（2026-12-28）
>
> 适用宿主：DSH Desktop 0.2.2 线、0.3.x、0.4.0 线（`0.4.0-rc.1` 已通过真机 GUI 实测；`0.4.0-alpha.1`、`0.4.0-alpha.2` 仍保持兼容）
>
> 文档范围：产品需求设计 · 架构设计 · 使用说明  
> 维护说明：需求时间线以 [`CHANGELOG.md`](CHANGELOG.md) 为准，架构细节以 [`DESIGN.md`](DESIGN.md) 和当前代码为准。本文是面向产品、研发与使用者的整合版说明。

---

## 0. 一页读懂

**Side chat 是 DSH 主会话旁的“平行工作线程”**：它从主会话的会话历史开始（0.2.x 含进行中的回合；0.3 起只含已完成的回合），默认隐藏、只读、不打扰主线；需要时可以把整段对话保存为顶层会话，或把结论以结构化回传（handoff）交回主会话。

| 维度 | 说明 |
| --- | --- |
| 产品形态 | DSH Desktop 插件（Host + Client 两半），不是独立应用 |
| 当前版本 | 2.7.2（2026-12-28，兼容修补：0.2.2 + 0.3.x + 0.4.0 线，含 `0.4.0-rc.1` 兼容验证与真机 GUI 回归通过） |
| 核心能力 | 会话历史继承、隐藏子会话、默认只读、保存为顶层会话、确认式回传 |
| 适用场景 | 旁支调研、代码走读、长文/PDF 阅读、方案对比、把结论交回主线 |
| 不适用 | 多代理编排、自动改代码、跨会话知识库、无人值守自动回传 |

三个关键词：

- **继承**：不是新开一个空白聊天，而是从主会话已完成的 durable 历史继续，包含工具调用与图片（进行中的回合不计入）。
- **隔离**：侧边对话是一条隐藏的子会话，不使用托管 subagent 的结算通知，不会自动唤醒主会话。
- **可控回传**：只有用户勾选确认并点击发送，内容才会进入主会话；「仅告知」不唤醒主会话，「继续/委托/提问」才走正常 follow-up。

---

## 1. 产品定位与问题

### 1.1 背景

DSH 的主会话通常承载一个长任务：改一个模块、读一份长文档、排查一个线上问题。任务越长，上下文越贵，用户越不敢在主会话里问“旁支问题”：

- 问了，主线会被旁支内容污染，后续每一轮都要背着这段历史；
- 不问，问题悬着，影响判断；
- 复制到新会话问，又要重新交代背景，之前的工具结果、文件路径、图片都带不过去；
- 用子代理问，子代理完成后可能自动把结果送回主会话，甚至在主会话里唤醒一轮，用户失去节奏控制。

Side chat 要解决的就是这个夹缝：**既要有完整上下文，又不能打扰主线**。

### 1.2 问题陈述

| 编号 | 问题 | 具体表现 | 对用户的影响 |
| --- | --- | --- | --- |
| P1 | 上下文断裂 | 新会话没有主会话的历史、工具结果、附件和进行中状态 | 反复解释背景，回答质量下降 |
| P2 | 主线污染 | 在主会话追问旁支问题，历史越来越长，主线被带偏 | 主任务成本上升，注意力被打断 |
| P3 | 回传失控 | 托管 subagent 的续聊会以 `subagent-settled` 形式回到主会话并唤醒 | 用户没点发送，主会话却动了 |
| P4 | 成果难沉淀 | 临时侧边聊天关掉就散了，不能保存、不能继续、不能编辑 | 调研结论无法复用 |
| P5 | 体验割裂 | 另开窗口、复制粘贴、没有原生入口，还可能与 Better Sidebar 冲突 | 使用成本高，不如不用 |
| P6 | 恢复性差 | DSH 刷新或重启后，旧侧边对话不能继续，保存也失败 | 长任务中的侧边工作被中断 |

### 1.3 产品定位

**会话级的平行工作线程（session-scoped side channel）**，而不是“另一个聊天窗口”。

它附着在一个主会话上，从该会话的快照开始，拥有自己的子会话、模型选择和工具边界；它的输出只有两个正式出口：

1. **保存**：把整段线程写成一个正常、可编辑的顶层会话；
2. **回传**：把某条最终回复以结构化 handoff 写回主会话。

在这两个出口之前，它对主会话是“隐形”的。

### 1.4 设计原则

1. **继承而不打断**：创建时只读取主会话快照，不向主会话写消息、不触发主会话回合。
2. **默认安全**：侧边对话默认只读，由 Host 的工具 guard 强制，不是提示词约束；需要编辑必须显式确认。
3. **显式回传**：没有任何自动回传；每次回传都要选意图、写摘要、勾选确认。
4. **可沉淀**：线程可保存为顶层会话，可冷恢复，草稿与引用可跨刷新保留。
5. **原生共存**：使用宿主的插槽、侧边栏 tab 和主题变量，不接管 `files`、guide 或 Better Sidebar 的 `sidechat`。
6. **可恢复**：子会话持久化；保存有持久日志回退；刷新/重启后尽量恢复。
7. **可观测**：只读拒绝与回传都会写审计日志，便于定位“为什么它动了/为什么它没动”。

### 1.5 非目标

- **不是多代理编排器**：不负责拆任务、并行调度、汇总多路结果。
- **不是自动改代码的沙箱**：默认只读；编辑是临时例外，不是产品主张。
- **不是跨会话知识库**：没有全局索引、没有长期记忆、不替代 `session_search`。
- **不是无人值守通道**：回传必须有人确认；不做自动审批、自动继续。
- **不是 A2A 协议实现**：handoff 是 Level 2（意图 + 卡片 + 来源），不做 ack/ignore、撤销、跨进程幂等。
- **不替代顶层会话**：需要长期编辑、多人协作、完整工具能力时，保存后到顶层会话继续。

### 1.6 目标用户与典型场景

| 用户 | 场景 | 获得的价值 |
| --- | --- | --- |
| 开发者 | 主会话在改 bug，侧边问“这个模块的调用链是什么” | 不打断主线的代码走读；只读安全 |
| 开发者 | 把日志/PDF 拖进侧边对话，问异常点 | 附件直接进入上下文，不污染主会话 |
| 研究员/写作者 | 主会话在写长文，侧边核对事实、找矛盾 | 平行审阅，结论可保存 |
| 产品/运营 | 对比两个方案，分别开两条线程 | 每条线程独立模型/强度，互不干扰 |
| 任何用户 | 调研完成后把结论交回主会话继续执行 | 确认式 handoff，意图明确 |

---

## 2. 需求设计

### 2.1 需求演进时间线

> 时间均为 Asia/Shanghai（UTC+8）。仓库可追溯的最早版本是 **2.0.0（2026-11-27）**；1.x 的具体日期没有在仓库中记录，只能确定它早于 2.0.0。以下时间节点以 [`CHANGELOG.md`](CHANGELOG.md) 为准。

#### 2.1.1 四个阶段

| 阶段 | 时间 | 主题 | 要解决的问题 | 代表版本 |
| --- | --- | --- | --- | --- |
| 0 概念验证 | ≤ 2026-11-26 | 用托管 subagent 验证“带上下文的侧边对话” | 这个需求是否成立；完整上下文是否足够 | 1.x |
| 1 运行时重建 | 2026-11-27 | 切断自动回传与托管回收，建立自有运行时 | 侧边对话必须“活着，但安静” | 2.0.0–2.3.2 |
| 2 公开发布 | 2026-12-01 | 变成可安装、可分发的产品 | 从内部实验到 npm / 市场 | 2.3.2 / 2.3.3 |
| 3 体验完善 | 2026-12-02–12-07 | 草稿、引用、主题、拖放、输出面、运行中入口、回传可靠性 | 日常可用性与细节 | 2.3.4–2.5.2 |

2.0.0–2.3.2 都发生在 2026-11-27。这不是十几个独立的产品方向，而是同一天里围绕“让侧边对话安静地活着”连续收敛的结果。

#### 2.1.2 需求增量明细

| 时间 | 版本 | 类型 | 需求增量 | 目标（解决什么问题） |
| --- | --- | --- | --- | --- |
| ≤ 2026-11-26 | 1.x | 概念验证 | 托管 subagent 的侧边对话 | 验证需求是否成立；暴露回传、回收、保存与共存四类结构性问题 |
| 2026-11-27 | 2.0.0 | 新增能力 | 独立 Plan B 运行时：隐藏 Session/Agent + 自有路由 + 自定义 composer | 不再产生 `subagent-settled`，不再被托管回收；线程可长期续聊 |
| 2026-11-27 | 2.0.0 | 新增能力 | 默认只读 + Host 强制 guard | 让“先问、不改”成为安全默认，而不是靠提示词 |
| 2026-11-27 | 2.0.0 | 新增能力 | 保存为顶层会话 | 让旁支成果可沉淀、可编辑、可继续 |
| 2026-11-27 | 2.0.0 | 兼容 | `Side:` 标题 + 原生侧边栏 tab kind | 与 Better Sidebar 共存，不被误判为任务页 |
| 2026-11-27 | 2.0.1 | 修复 | 只读态 `read` 可见性；`/permissions` | 只读不能误伤读工具；徽标必须显示 Host 真实状态 |
| 2026-11-27 | 2.0.2 | 新增能力 | 冷恢复 | DSH 重启后旧线程仍可继续 |
| 2026-11-27 | 2.1.0 | 体验 | 点击即建空线程、composer 置底、首问命名 | 去掉“先在 guide 页输入再跳转”的两段式；入口即工作台 |
| 2026-11-27 | 2.2.0 | 新增能力 | 附件：图片/文件/拖放 | 让侧边对话能处理截图、PDF、日志等真实材料 |
| 2026-11-27 | 2.2.1 / 2.2.2 | 新增/修复 | handoff 卡片 + 默认隐藏正文 | 回传在消息流里可识别、可操作，不干扰阅读 |
| 2026-11-27 | 2.3.0 | 新增能力 | 思考强度选择 | 同一模型下控制推理深度与成本 |
| 2026-11-27 | 2.3.1 / 2.3.2 | 安全修复 | 卡片归属校验 + 继承历史整行隐藏 | 防止在错误会话继续 handoff；避免把 handoff 当本地输入 |
| 2026-12-01 | 2.3.2 | 发布 | npm 公开发布；功能与 2.3.2 一致 | 从仓库走向可安装、可分发的产品 |
| 2026-12-01 | 2.3.3 | 修复 | 保存回退持久日志 | 刷新/重启后仍能保存 |
| 2026-12-02 | 2.3.4 | 体验 | 输出面白名单、面板级拖放、暗色主题、工具行统一 | 侧边对话里的 GenUI、拖放、暗色发送键可用 |
| 2026-12-06 | 2.3.5 | 体验 | 草稿按线程持久化 | 切 tab 会卸载 composer，草稿不能丢 |
| 2026-12-06 | 2.4.0 / 2.4.1 | 新增能力 | 框选引用 + 输入区顶部 chip + 数量限制 | 引用消息片段提问；发送后为原生 `> ` 引用块 |
| 2026-12-06 | 2.5.0 | 体验 | 引用改为 contenteditable 行内编辑器；草稿改 segments；运行中入口回退 dock | 引用与正文混排、与宿主 QuotePreview 同构；主会话运行中入口不消失 |
| 2026-12-06 | 2.5.1 | 修复 | 右栏 tab 标题跟首问；空线程保存只算自有消息；chip 原子性 + 选区/插入/Backspace 守卫 | 首问后 tab 显示 `Side: …`；纯继承历史不能保存；chip 后可继续输入默认色文字，引用不可被光标进入 |
| 2026-12-07 | 2.5.2 | 修复 | 运行中 inform 排队 append 逃出宿主发布窗口（重试 + 审计）；同一 handoff 在途 continue 去重 | 主会话回合结束后“仅告知”可靠落库；重复继续只唤醒一次，第二次返回 409 |

#### 2.1.3 关键转折：1.x 为什么必须重写

1.x 用托管 subagent 实现侧边对话，验证了需求，但暴露出四个结构性问题：

1. **结算通知会回到主会话**：首轮用 `delivery: "caller"` 可以只回给调用方，但后续 `subagents/prompt` 续聊默认走 parent delivery，最终以 `subagent-settled` 写进主会话并唤醒它。
2. **托管激活会被回收**：首轮结束后托管运行时回收侧边对话，后续续聊和保存都找不到活的 Agent。
3. **生命周期不属于插件**：插件无法保证“创建后一直安静地存在”，只能修补通知和 tab。
4. **Better Sidebar 误判**：新子代理会触发它的自动任务页，侧边对话被当成任务打开。

2.0.0 的选择是 **Plan B**：插件自己创建并持有一个隐藏的 Session/Agent，自己拥有 create / prompt / stop / save / models 等路由，直接调用子 Agent。这样没有托管结算，也没有托管回收；代价是插件必须自己维护 composer、保存、回传和只读边界。今天的产品形态就是从这个取舍长出来的。

### 2.2 需求架构图

需求架构按四层阅读：**产品目标 → 能力域 → 需求项（首次交付版本）→ 验收**。箭头表示“由哪个能力支撑哪个目标”，不表示调用关系；逐条需求见 2.3。

```mermaid
flowchart TB
    subgraph G["① 产品目标"]
        direction LR
        G1["G1 完整上下文"]
        G2["G2 主线零打扰"]
        G3["G3 成果可沉淀"]
        G4["G4 回传可控"]
        G5["G5 原生低打扰"]
    end

    subgraph C["② 能力域"]
        direction LR
        C1["C1 上下文继承"]
        C2["C2 隔离运行时"]
        C3["C3 只读安全"]
        C4["C4 对话工作台"]
        C5["C5 会话沉淀"]
        C6["C6 结构化回传"]
        C7["C7 兼容与恢复"]
    end

    subgraph R["③ 需求项（首次交付版本）"]
        direction LR
        R1["FR-02 全量种子<br/>2.0.0"]
        R2["FR-03 隐藏子会话<br/>2.0.0"]
        R3["FR-04 只读边界<br/>2.0.0 / 2.0.1"]
        R4["FR-05/06 对话与模型<br/>2.0.0 / 2.3.0 / 2.5.1"]
        R5["FR-07/08/09 附件·引用·草稿<br/>2.2.0 / 2.3.5 / 2.4.x / 2.5.x"]
        R6["FR-11 保存顶层<br/>2.0.0 / 2.3.3 / 2.5.1"]
        R7["FR-12 确认式回传<br/>2.0.0 / 2.2.x / 2.3.x / 2.5.2"]
        R8["FR-13/14 恢复与共存<br/>2.0.0 / 2.0.2"]
        R9["FR-01/10/15–18 入口·历史·体验<br/>2.0.0–2.5.2"]
    end

    subgraph V["④ 验收"]
        direction LR
        V1["用例 A–L"]
        V2["发布门禁"]
        V3["真实会话回归"]
    end

    G1 --> C1
    G2 --> C2
    G2 --> C3
    G3 --> C5
    G4 --> C6
    G5 --> C4
    G5 --> C7

    C1 --> R1
    C2 --> R2
    C3 --> R3
    C4 --> R4
    C4 --> R5
    C4 --> R9
    C5 --> R6
    C6 --> R7
    C7 --> R8

    R1 --> V1
    R2 --> V1
    R3 --> V1
    R4 --> V1
    R5 --> V1
    R6 --> V1
    R7 --> V1
    R8 --> V1
    R9 --> V1
    V1 --> V2
    V1 --> V3
```

**读图要点**：

- 左侧三个目标是“完整、安静、可控”，右侧两个目标是“能沉淀、像原生功能”；它们共同约束了中间七个能力域。
- 只读安全（C3）同时服务“零打扰”和“可控回传”：既防止旁支改工作区，也避免未确认的内容流回主线。
- 恢复与兼容（C7）是横切能力，贯穿创建、保存和共存，不是一个独立功能点。

### 2.3 功能需求清单

| ID | 需求 | 说明 | 验收要点 | 首次交付 |
| --- | --- | --- | --- | --- |
| FR-01 | 入口与创建 | 最新 assistant 动作行入口；主会话运行中回退 composer 环境行；空白会话回退 dock；侧边栏 guide；点击即建空线程并打开正式 UI | 入口位置正确；不出现于子会话；运行中任意时刻恰好一个入口；创建后 composer 置底、控件可见 | 2.0.0 / 2.1.0 / 2.5.0 |
| FR-02 | 会话历史继承 | 0.2.x：从主会话 durable 事件快照生成完整种子（含工具调用/结果、图片，进行中回合补 `interrupted`）；0.3 起：由 subagent 管理器按 `turn/end` fork 已完成回合 | 继承历史完整；首问即可引用主会话内容；0.2.x 不闭合回合被冻结，0.3 起进行中的回合不带入 | 2.0.0 / 2.7.0 |
| FR-03 | 隔离运行 | 隐藏子会话 `origin=subagent` + `parentSession`；descriptor 在种子边界之后；不经过托管结算 | 主会话无 `subagent-settled`；创建/续聊不唤醒主会话 | 2.0.0 |
| FR-04 | 只读边界 | Host 根 guard + 子会话 scoped restrict；默认只读；徽标可临时开启编辑 | 写/命令/子代理被拒；读工具可用；开启编辑需 `confirmed:true` | 2.0.0 / 2.0.1 |
| FR-05 | 对话与流式 | 自定义 composer；发送、继续、停止；首问命名并同步右栏 tab 标题；错误提示 | 流式回复；停止后仍可继续；首问后会话与 tab 标题均为 `Side: …` | 2.0.0 / 2.1.0 / 2.5.1 |
| FR-06 | 模型与思考强度 | 模型目录选择；推理强度选择；无目录时回退继承模型 | 模型切换生效；无 effort 元数据时隐藏选择器 | 2.3.0 |
| FR-07 | 附件 | 图片/普通文件；拖放；8 个上限；只读路径；内存暂存 | 图片可理解（多模态模型）；文件可 `read`；刷新后附件丢失 | 2.2.0 / 2.3.4 |
| FR-08 | 引用 | 框选文本 → Quote text → contenteditable 行内 chip；可与正文混排；最多 8 条、每条 8000 字、总量 64000 字；发送按宿主规则序列化为 `> ` 块 | chip 原子可删；chip 后输入保持默认色；刷新后引用随草稿恢复；发送后为原生引用 | 2.4.0 / 2.4.1 / 2.5.0 / 2.5.1 |
| FR-09 | 草稿 | 按 child 持久化；segments（text/quote 混排）存 localStorage；切 tab/刷新恢复；发送成功清除；新线程不继承；旧纯文本迁移 | 草稿跨刷新恢复；上限 50 条 / 256K / 1M | 2.3.5 / 2.5.0 |
| FR-10 | 继承历史折叠 | 默认隐藏种子回合，只显示自己的回合；历史按钮切换；按 child 作用域 | 打开不刷屏；展开/折叠正确；边界为首个自有回合 | 2.0.0 |
| FR-11 | 保存为顶层会话 | 把完整线程写成普通顶层会话；同 workspace；标题 `Side chat`；重启后可保存；空线程/纯继承历史不保存 | 保存后会话可编辑；无 parent/origin；没有自己的消息时报 `child-empty` | 2.0.0 / 2.3.3 / 2.5.1 |
| FR-12 | 确认式回传 | 意图（仅告知/继续/委托/提问）、摘要、确认框；inform 不唤醒且运行中排队可靠落库；continue 等在途去重；卡片 | 未确认 400；inform 无唤醒且回合结束后出现；卡片可继续/打开；同一 handoff 重复继续 409、不重复唤醒 | 2.0.0 / 2.2.x / 2.3.x / 2.5.2 |
| FR-13 | 恢复 | 冷恢复 `agents.resume`；保存回退 `sessionPersistence.open` | DSH 重启后旧线程可继续；刷新后可保存 | 2.0.2 / 2.3.3 |
| FR-14 | 兼容与共存 | 原生 tab kind；`Side:` 标题；20 秒任务 tab 回退；不接管 files/guide/sidechat | Better Sidebar 开关两种状态正常；内置 subagent 不冲突 | 2.0.0 |
| FR-15 | 可观测与审计 | 只读拒绝日志；回传审计日志（含排队 append 的 `stage:'append'`）；不记录正文 | 日志可定位会话/工具/意图/投递阶段；无内容泄露 | 2.0.0 / 2.2.1 / 2.5.2 |
| FR-16 | 国际化与主题 | 中英文文案；宿主主题 token；暗色发送键可读 | 两种语言完整；明暗主题正常 | 2.0.0 / 2.3.4 |
| FR-17 | 安装与发布 | 市场/npm/本地 link；npm 包名；MIT | 安装后可启用；包内容完整；版本正确 | 2.3.3 |
| FR-18 | 输出面 | `validate_dsh_ui` / `render_ui` 在侧边对话可用 | GenUI 可在侧边对话内渲染 | 2.3.4 |

### 2.4 非功能需求

| ID | 类别 | 要求 | 验收/说明 |
| --- | --- | --- | --- |
| NFR-01 | 安全 | 默认拒绝；只读由 Host 强制；编辑/回传/继续必须显式确认 | guard 三层；`confirmed:true`；403/400 |
| NFR-02 | 可靠性 | 刷新/重启后尽量可恢复；保存不因内存镜像丢失而失败；运行中 inform 排队投递不丢失 | 冷恢复；`sessionPersistence.open` 回退；2.5.2 `setImmediate` + 重查 + 3×60ms 重试 |
| NFR-03 | 性能与容量 | 大历史不刷屏；大附件可传；草稿与引用有上限 | CSS 折叠；16 MiB body；8 个附件；草稿 50/256K/1M；引用 8/8000/64000 |
| NFR-04 | 兼容 | DSH 0.2.2 线（≥0.2.2-rc.2，<0.3.0）、0.3.x 或 0.4.0 线；Better Sidebar 开/关；明暗主题；中英文 | 用例 I/J；locale 与 token |
| NFR-05 | 可观测 | 拒绝、回传、排队 append 可追溯；日志不记正文 | `%TEMP%` 两份日志；handoff 含 `stage:'append'` |
| NFR-06 | 可维护 | 路由与 descriptor 版本化；测试与发布门禁 | `version: 3`；A–L 用例；release-check |
| NFR-07 | 隐私 | 草稿只在本机浏览器；回传内容只在用户确认后写入主会话 | localStorage；审计仅元数据 |

### 2.5 验收与发布门禁

| 层级 | 内容 | 通过标准 |
| --- | --- | --- |
| 静态检查 | `node --check index.js`、`node --check client.js` | 无语法错误 |
| 冒烟 | `smoke-client`、`smoke-save`、`smoke-routes`、`smoke-handoff-queue` | 2.5.2：80 / 37 / 42 / 62 项通过；关键路径可运行 |
| 端到端 | 用例 A–L（安装、入口、继承、只读、模型、附件、保存、回传、恢复、共存、升级、发布、UI 专项） | 与 [`tests/TEST-CASES.md`](tests/TEST-CASES.md) 一致 |
| 真实会话回归 | 真实 child、真实 PDF、真实主会话运行中/空闲 | 无 `subagent-settled`；保存/回传符合预期 |
| 发布 | `release-check`、`npm pack --dry-run`、版本/tag/市场条目 | 包内容完整；版本一致 |

### 2.6 约束、风险与未完成项

| 类别 | 约束/风险 | 影响 | 当前应对 |
| --- | --- | --- | --- |
| DOM 依赖 | 继承历史折叠依赖 Chat 的 `data-chat-turn` 分组 | DSH 改标记后“历史”可能找不到种子回合 | 用例覆盖；升级时回归 |
| 选区 API | 行内引用依赖 contenteditable / Selection / Range | 宿主或浏览器差异可能影响插入、删除与光标守卫 | chip 原子化；L7 覆盖；回归 `selectionchange` 与 Backspace |
| 白名单维护 | 只读 allowlist 是显式集合 | 新读工具默认被拒 | 新版本按需补充；README 说明 |
| 浏览器存储 | 草稿在 localStorage，受配额与清理策略影响 | 草稿可能被淘汰/清空 | 50 条 / 256K / 1M 上限；最近优先 |
| 模型目录 | 依赖 `sessionController.modelCatalog()` | 目录不可读时只有继承模型 | 回退并隐藏不可用选择 |
| 发布窗口 | 宿主在 `Session.commit()` 发布期间禁止重入 append | 运行中 inform 若在 `turn/end` 观察者里同步写，会被宿主拒绝并静默丢失 | 2.5.2：`setImmediate` 逃出窗口 + 重查运行中 + 3×60ms 重试 + `stage:'append'` 审计；smoke 62 项 |
| 在途 continue | `followup` 运行中只进宿主 inbox，尚未落日志 | 同一 handoff 的第二次 continue 可能重复唤醒 | 2.5.2：`pendingContinues` 进程内去重 + 10 分钟 TTL；跨进程仍不保证 |
| 回传层级 | 只做 Level 2（意图 + 卡片 + 来源），2.5.2 增加进程内在途幂等 | 无 ack/ignore、撤销、跨进程幂等、A2A | 明确文档；字段预留 |
| 旧线程 | 1.x 托管线程仍有结算通知与回收限制 | 续聊可能唤醒主会话 | 建议保存后到顶层继续 |
| 兼容命名 | `Side:` 前缀是 Better Sidebar 的兼容约定 | 对方过滤规则变化可能失效 | 20 秒任务 tab 回退 |
| 信任模型 | 确认是 UX 边界，不是密码学证明 | 单用户桌面场景足够；多租户不适用 | 文档标注；不做越权承诺 |

---

## 3. 架构设计

### 3.1 架构总览

Side chat 的架构可以概括为：**一个客户端交互层 + 一个 Host 编排层 + 一组 DSH 宿主能力 + 三类数据**。插件不实现模型运行时，也不复制 DSH 的 agent/session 存储；它做的是把宿主已有能力编排成一条“隐藏、只读、可保存、可回传”的侧边线程。

| 平面 | 运行位置 | 主要组成 | 职责 |
| --- | --- | --- | --- |
| 交互面 | DSH 渲染进程 | `client.js`、宿主插槽、composer、回传对话框、卡片 | 入口、输入、展示、本地暂存；不直接接触文件系统与 Agent |
| 编排面 | DSH Host（Node） | `index.js`、11 个 POST 路由、种子构建、保存、回传、只读 guard | 把用户动作翻译成宿主调用；维护边界与审计 |
| 能力与数据面 | DSH 核心与存储 | `agents`、`sessions`、`tools`、`presets`、`workspace`、`sessionPersistence`、日志 | 真正执行模型回合、持久化事件、限制工具 |

这样分层带来三个直接结果：

1. **客户端不碰 Agent**：所有创建、续聊、保存、回传都经过 Host 路由，权限与参数校验集中在 Host。
2. **Host 不碰渲染**：Host 只返回结构化结果，界面由 client 用宿主插槽渲染，天然跟随主题与布局。
3. **边界可验证**：只读、确认、容量限制都在 Host 侧，UI 被绕过也不会失效。

### 3.2 技术架构图

```mermaid
flowchart TB
    subgraph UI["① 用户界面：DSH 主会话 / 侧边栏"]
        direction LR
        U1["主会话 Chat<br/>动作行 / 运行中 dock"]
        U2["侧边对话正式页<br/>子会话聊天 tab · 标题实时"]
        U3["侧边栏入口 / guide 页"]
        U4["回传对话框<br/>shell.overlay"]
    end

    subgraph CL["② Client 插件（client.js）"]
        direction LR
        C1["入口与创建<br/>entry / launcher"]
        C2["自定义 Composer<br/>contenteditable · 引用 chip"]
        C3["控件：只读徽标 / 历史 / 保存"]
        C4["回传卡片与对话框"]
        C5["草稿 segments · 附件暂存"]
        C6["localStorage<br/>children / drafts"]
        C7["Tab 标题<br/>实时 session title"]
    end

    subgraph API["③ HTTP 边界"]
        direction LR
        A1["POST /side-discussion/api/*<br/>仅 POST · 16 MiB · 统一错误"]
    end

    subgraph HOST["④ Host 插件（index.js）"]
        direction LR
        H1["createThread<br/>快照 + 种子 + 派生会话"]
        H2["promptThread / stopThread<br/>续聊 / 冷恢复 / 取消"]
        H3["save<br/>顶层会话"]
        H4["handoff / handoff-continue<br/>排队投递 · 在途幂等"]
        H5["只读 Guard<br/>根 guard + scoped restrict"]
        H6["models / permissions<br/>set-editable"]
    end

    subgraph CORE["⑤ DSH 宿主核心"]
        direction LR
        K1["agents<br/>create / resume / followup"]
        K2["sessions<br/>append / snapshotEvents"]
        K3["sessionPersistence<br/>sessionTitle"]
        K4["presets · workspace<br/>attachments"]
        K5["tools<br/>guard / restrict / definitions"]
    end

    subgraph DATA["⑥ 数据与存储"]
        direction LR
        D1["父会话日志<br/>主会话 durable events"]
        D2["子会话日志<br/>seed + descriptor"]
        D3["保存的顶层会话<br/>Side chat"]
        D4["localStorage<br/>children / drafts(segments)"]
        D5["%TEMP% 审计日志<br/>guard / handoff / append"]
    end

    U1 --> C1
    U2 --> C2
    U3 --> C1
    U4 --> C4
    C1 -->|"create / prompt / stop"| A1
    C2 -->|"prompt / stop / models"| A1
    C3 -->|"permissions / set-editable / save"| A1
    C4 -->|"handoff / handoff-continue"| A1
    C5 --> C2
    C6 --> C5
    C7 --> U2
    A1 --> H1
    A1 --> H2
    A1 --> H3
    A1 --> H4
    A1 --> H5
    A1 --> H6
    H1 --> K1
    H1 --> K2
    H2 --> K1
    H3 --> K1
    H3 --> K3
    H4 --> K2
    H4 --> K1
    H5 --> K5
    H6 --> K1
    H6 --> K5
    K1 --> D2
    K2 --> D1
    K2 --> D2
    K3 --> D2
    K4 --> D2
    K5 --> D2
    H3 --> D3
    C6 --> D4
    H5 --> D5
    H4 --> D5
```

**读图顺序**：

1. 从左上角开始：用户在主会话或侧边栏触发一个动作。
2. 动作进入 `client.js`，被翻译成 11 个路由中的某一个，统一走 `/side-discussion/api`。
3. Host 按路由分派：创建走 `createThread`，续聊走 `promptThread`，保存走 `save`，回传走 handoff。
4. Host 只调用 DSH 暴露的 `agents` / `sessions` / `tools` / `presets` / `workspace`，不直接操作文件。
5. 数据落在两类持久化（父/子会话日志、保存的顶层会话）和两类本地状态（localStorage、Host 内存）。
6. 只读 guard 在工具调用点拦截，不在 UI 层；审计日志只记录元数据。
7. 客户端还订阅子会话实时 title，使右栏 tab 标题跟随首问更新（2.5.1+）；这只读 session 列表，不额外写日志。

### 3.3 组件与职责

#### 3.3.1 Client 组件

| 组件 | 代码位置 | 职责 | 关键行为 |
| --- | --- | --- | --- |
| 入口 `entry` | `client.js` `createEntry` | 在主会话动作行、空白会话或运行中 composer 显示“侧边对话” | 运行中动作行入口隐藏、dock 入口显示；点击即 POST `create` 并打开正式页 |
| 侧边栏 `launcher` | `createLauncher` | 侧边栏 `+` 菜单里的“开启侧边对话” | 先 POST `create`，再以替换 tab 方式打开 |
| 自定义 composer | `createSideChatComposer` | 侧边对话的 contenteditable 输入、行内引用、发送、停止、模型、强度、附件 | 引用 chip 与正文混排；草稿 segments 300ms 防抖；发送成功才清草稿 |
| Tab 标题 | `createHostChatTitle` | 让宿主 `subagentchat` tab 跟随子会话实时标题 | 注册 `sidebar.right.pane.tab.title`；按 `HOST_CHAT_ID` 解析 child；无 title 回退 tab.title |
| 只读徽标 | `createReadOnlyBadge` | 显示“只读/可编辑”，点击切换 | 原生确认后 POST `set-editable`，仅当前 child |
| 历史开关 | `createHistoryToggle` | 显示/折叠继承历史 | 在聊天容器上设 `data-sd-child` / `data-sd-history` |
| 保存按钮 | `createSave` | 把线程保存为顶层会话 | 仅当本页 child 属于当前主会话时显示 |
| 回传入口 | `createForwardAction` | 侧边对话动作行的“回传到主会话” | 汇总本页 ASSISTANT 消息，打开对话框 |
| 回传对话框 | `createForwardDialog` | 意图、摘要、确认、发送 | 确认框默认未勾选；无快捷键提交 |
| 回传卡片 | `createHandoffCard` | 在主会话消息流中渲染 handoff | 仅 `handoffParent === sessionId` 可交互；正文默认隐藏 |
| 本地暂存 | `drafts` / `attachmentStashes` | 草稿（含引用 segments）、附件 | 草稿持久化；附件仅内存 |

**客户端槽位**：

| 槽位 | id | order | 用途 |
| --- | --- | --- | --- |
| `conversation.chat.assistant-actions` | `side-discussion-entry` | 30 | 最新 assistant 动作行入口 |
| `conversation.chat.assistant-actions` | `side-discussion-forward` | 40 | 回传入口 |
| `conversation.composer.dock` | `side-discussion-entry`（dock 实例） | 2 | 空白会话或主会话运行中的兜底入口 |
| `conversation.input.left` | `side-discussion-readonly` | 28 | 只读/可编辑徽标 |
| `conversation.input.left` | `side-discussion-history` | 29 | 历史折叠 |
| `conversation.input.left` | `side-discussion-save` | 30 | 保存为顶层会话 |
| `conversation.composer` | `side-discussion-composer` | — | 自定义 composer |
| `conversation.chat.user.before` | `side-discussion-handoff` | — | 回传卡片 |
| `shell.overlay` | `side-discussion-forward-dialog` | — | 回传对话框 |
| `sidebar.right.pane.tab` | `side-discussion` | — | 侧边栏入口 |
| `sidebar.right.pane.tab.title` | `HOST_CHAT_ID` | — | 子会话 tab 标题（实时 session title） |
| `sidebarRightTabs` | kind `side-discussion` | — | 子会话 tab 类型 |

**入口创建流程**：

1. 用户点击入口。`createEntry` 先判断当前会话不是 subagent 会话。
2. 内联实例只在“当前显示的最新 assistant 消息”且主会话未运行时出现；dock 实例在空白会话或主会话运行中出现；运行结束后自动回到动作行，保证任意时刻只有一个入口。
3. 点击后调用 `callApi('create', { parentSessionId, text: '' })`，创建 **空线程**，而不是先跳 guide 页。
4. 成功后 `rememberChild` 记录 `child → parent + firstOwnTurn`，并打开：
   `dsh-resource://subagentchat/session/<child>?parent=<parent>&mode=continuable`
5. 打开后启动 20 秒的 `suppressAutoTaskTabs`：若 Better Sidebar 把子会话误判成任务页并新开 tab，插件会关闭它，再聚焦回子会话聊天 tab。
6. 用户在正式页输入首问，Host 把会话标题改成 `Side: <首行>`；`createHostChatTitle` 订阅 session 列表，右栏 tab 标题随之更新（2.5.1+；不依赖 tab 初始 label）。

**为什么需要自定义 composer**：

- 宿主的普通 composer 绑定当前会话，无法直接向隐藏子会话发送。
- 侧边对话需要额外的控件（只读徽标、历史、保存、模型、强度、引用、草稿）。
- composer 在切 tab 时会卸载（`keepMounted:false`），所以草稿必须离开组件生命周期，落到 localStorage。

#### 3.3.2 Host 组件与路由

| 路由 | 请求体 | 作用 | 主要成功返回 | 常见错误 |
| --- | --- | --- | --- | --- |
| `create` | `{parentSessionId, text?}` | 读取父会话快照，创建隐藏子会话；`text` 非空时作为首问 | `{ok:true, childSessionId, parentSessionId, mode:'custom', firstOwnTurn}` | `parent-unavailable`、`agents-unavailable`、`create-failed` |
| `prompt` | `{childSessionId, parentSessionId, text?, attachments?}` | 续聊；必要时冷恢复；可带附件 | `{ok:true, childSessionId, parentSessionId, accepted:true}` | `parent-unavailable`、`child-unavailable`、`empty-prompt`、`attachment-rejected`、`attachments-unavailable` |
| `stop` | `{childSessionId, parentSessionId?}` | 取消正在生成的子 Agent 回合 | `{ok:true, childSessionId, accepted:true}` | `child-unavailable`、`stop-failed` |
| `models` | `{childSessionId}` | 读取模型目录与当前选择 | `{ok:true, available, catalog, selection?}` | 目录不可读时 `available:false`，不报错 |
| `select-model` | `{childSessionId, parentSessionId?, provider, model, reasoningEffort?}` | 切换子会话模型/强度 | `{ok:true, childSessionId, provider, model}` | `child-unavailable`、`model-unavailable` |
| `permissions` | `{childSessionId}` | 查询只读/可编辑状态 | `{ok:true, childSessionId, editable}` | `bad-request` |
| `set-editable` | `{childSessionId, parentSessionId?, confirmed:true, editable}` | 临时开启/关闭编辑 | `{ok:true, childSessionId, editable}` | `confirmation-required`、`child-unavailable` |
| `start` | `{parentSessionId, text}` | 旧托管入口，兼容 1.x | 旧格式 | `parent-unavailable`、`start-failed` |
| `save` | `{childSessionId, parentSessionId}` | 把线程保存成顶层会话 | `{ok:true, sessionId}` | `child-unavailable`、`child-empty`、`save-failed` |
| `handoff` | `{childSessionId, parentSessionId, intent, content, summary?}` | 结构化回传主会话 | `{ok:true, handoffId, intent, queued, woke}` | `confirmation-required`、`bad-intent`、`parent-unavailable` |
| `handoff-continue` | `{handoffId, parentSessionId, confirmed:true}` | 让主会话继续处理某条 inform | `{ok:true, handoffId, intent:'continue', queued, woke:true}` | `confirmation-required`、`parent-unavailable`、`handoff-not-found`、`already-active` |

**HTTP 边界约定**：

- 前缀：`/side-discussion/api`，由 `webServer.register({ kind:'prefix', path })` 注册。
- 只接受 `POST`；其他方法返回 `405 method-error`。
- 宿主未认证/拒绝请求时返回 `403 forbidden`。
- 请求体上限 **16 MiB**；超过返回 `413 too-large`。
- JSON 解析失败返回 `400 bad-json`；字段缺失/类型不对返回 `400 bad-request`。
- 宿主服务不可用时返回 `503 agents-unavailable` 或 `503 attachments-unavailable`。
- 统一错误形状：`{ ok:false, error:{ code, message } }`。
- `handoff` 路由额外要求 `confirmed === true`；`handoff-continue` 同样要求确认。

**`createThread` 的九个步骤**（`index.js:539`）：

1. `liveAgent(parent)`：从父会话拿活的 Agent，或经 `sessionController.resolveAgent` 解析；都拿不到时返回 `409 parent-unavailable`（不要求主会话正在生成）。
2. `parent.session.snapshotEvents()`：读取父会话 durable 事件快照，**只读**。
3. `buildSeed(events)`：保留全部事件；对未闭合回合调用 `openTurnClosers` 补：
   - `tool/result`（`isError`）、`TOOL_OUTCOME_UNKNOWN`、`TOOL_NOT_STARTED`；
   - `step/end`；
   - `turn/end { kind:'interrupted' }`。
   这样种子里的工具调用都有配对结果，回合有结束标记，模型不会看到“悬空”事件。
4. `childSetupFor(parent preset)`：子会话沿用父会话的 preset；同时读取父会话当前模型选择。
5. 生成 `label`（首行前 72 字或 `New thread`）和 `pinnedTitle = "Side: " + label`。
6. 组装 descriptor：
   `{version:3, mode:'continuable', provider:'side-discussion', label:pinnedTitle, agentProvider, agentModel}`。
7. `agents.create({ sessionId, seed, inheritedEventCount: seed.length, meta, agentOptions, setup })`：
   - `meta.cwd` 继承父会话工作区；
   - `meta.parentSession` 指向父会话；
   - `meta.isSeeded:true`；
   - `meta.origin:'subagent'`；
   - `meta.delegationDepth = 父深度 + 1`；
   - `meta.agentPreset` 记录 preset。
8. `session.append('subagent/descriptor', descriptor)`：**必须追加在继承事件之后**。DSH 的历史 API 会校验 descriptor 的序号不早于 `inheritedEventCount`，放在种子中间会破坏历史读取。
9. 记录 `childHandles`、`readOnlyChildren`，应用只读，`captureChild` 监听后续事件；`inbox.clear()` 清空子会话待处理投递；如果 `text` 非空就 `followup`；最后 `sessionTitle.rename(pinnedTitle)`。

`firstOwnTurn` 由 `firstOwnTurnOf(handle.agent)` 计算，而不是“种子事件数 + 1”：先找到 `session/end-seed`（`data.inherited === true`）的序号作为边界，再取边界之前最后一个 `turn/start` 的 `data.turn`，返回该值 + 1；读取异常时字段可能省略。它标记“第一条属于侧边对话自己的回合”，客户端用它决定历史折叠的边界。

**`ensureChildAgent` 的冷恢复**（`index.js:631`）：

1. 先 `agents.get(childSessionId)`，活的直接用。
2. 否则 `agents.resume({ resumeSessionId: childSessionId, setup })`，`setup` 重新挂父 preset。
3. 恢复后重新应用只读、重新 `captureChild`。
4. 再回退 `sessionController.resolveAgent`；全部失败返回 `409 child-unavailable`。

这条路径解决的问题是：DSH 刷新或重启后，内存里的 Agent 没了，但子会话日志还在；`resume` 让旧线程继续。

**`promptThread`**（`index.js:694`）：

1. 校验 `text` 或 `attachments` 至少有一个，否则 `400 empty-prompt`。
2. `ensureChildAgent`。
3. `renameFirstPrompt`：如果继承边界之后还没有自己的 user 消息，把标题改成 `Side: <首行>`。
4. 无附件：`followup(sideUserMessage(text))`。
5. 有附件：图片走 `attachments.admitPromptContent`，普通文件走 `attachments.admitEncodedFile`，拼成 parts 后发送。
6. 附件超过 8 个或类型/大小不合法时返回 `400 attachment-rejected`。

**`save`**（`index.js:975`）：

1. `hasConversation(events)`：只统计最后一次 `session/end-seed`（`data.inherited === true`）之后的 child 自有 `user/message` / `assistant/message`；没有则返回 `409 child-empty`。继承种子本身不算“内容”，所以空线程、或只有继承历史的新线程都不能保存（2.5.1+）。
2. 解析子会话：优先活 Agent 的 `snapshotEvents`；否则内存镜像 `childSnapshots`；否则 `sessionPersistence.open(childId,'read')` 读持久日志。
3. `buildSeed(events)` 重建种子。
4. `presets.resolve(header.agentPreset)` 解析 preset。
5. `agents.create` 新会话：
   - `sessionId` 新生成；
   - `seed` 为完整线程；
   - `inheritedEventCount = seed.length`；
   - `meta.isSeeded:true`；
   - **不带 `parentSession`、不带 `origin`**；
   - `delegationDepth:0`；
   - 保留 `agentPreset`。
6. `workspace.attachSession` 把新会话挂到同一工作区；失败只 warn，不回滚。
7. `sessionTitle.rename('Side chat')`。
8. 返回 `sessionId`；客户端 `sessions.retain` 后打开。

**保存的语义是“复制”，不是“移动”**：原子会话仍在，保存出来的是一个新的顶层会话。这样用户可以继续在侧边对话里工作，也可以把保存的会话当独立文档继续编辑。代价是两边不会自动同步。

**`handoff` / `handoff-continue`**（`index.js:1174` / `1197`）：

1. 校验 `confirmed === true`、`intent` 合法、`content` 非空。
2. `resolveParentAgent` 找主会话 Agent；解析不到返回 `409 parent-unavailable`（空闲但已打开的主会话仍可用）。
3. 生成 `handoffId = "handoff-" + uuid`，拼 `user/message`：
   - `source.kind = 'user'`；
   - `source.handoffSource = 'plugin:dsh-side-discussion'`；
   - `handoffId / handoffIntent / handoffSummary / handoffChild / handoffParent / handoffConfirmedBy:'user' / handoffRequiresReply`；
   - `content` 为问题 + 回复 + 摘要（按需编辑）。
4. 按意图分流：
   - **inform**：主会话空闲时直接 `parent.session.append('user/message', ..., {surfaceOp:'append'})`，**不唤醒**；运行中交给 `queueHandoff` 排队，返回 `queued:true`。
   - **continue / delegate / ask**：`parent.followup(message)`，唤醒主会话；运行中同样返回 `queued:true`。
5. 写 handoff 审计日志（仅元数据）；排队投递成功/失败额外写 `stage:'append'`。
6. 返回 `{handoffId, intent, queued, woke}`。

**排队 append（2.5.2 修复）**：`queueHandoff`（`index.js:1074`）在运行中订阅 `turn/end`，但**不在观察者里同步 append**——宿主 `Session.commit()` 发布期间 `entry.appending=true`，重入 `Session.append()` 会抛 `session append cannot reenter while another append is being published`，旧实现只 warn 就静默丢失。现在用 `setImmediate` 逃出发布窗口，append 前重查 `agentIsRunning`；如果已开新回合就继续等下一个 `turn/end`；失败重试 3 次、每次 60ms，仍失败写 `stage:'append', ok:false` 并 warn；插件卸载时释放订阅，不再补写。因此 `queued:true` 只表示“已受理”，不表示“已落库”；回合结束后 30 秒内出现卡片属于正常。

**`handoff-continue` 的在途幂等（2.5.2 修复）**：`followup` 在主会话运行中只进宿主 inbox、还没落日志，日志扫描看不到第一次继续。现在用 `pendingContinues`（key 为 `parentSessionId + handoffId`）在排队期间记录在途：同一 handoff 的第二次 continue 直接 `409 already-active`；落日志后由原有 `handoffRef` 扫描接管并清记录；`followup` 抛错立即清；TTL 10 分钟兜底，插件卸载清空。客户端把 `already-active` 当作“已继续”，卡片直接置完成，不显示失败、不重复唤醒。

#### 3.3.3 DSH 依赖

| 宿主能力 | 调用点 | 用途 | 失败时的行为 |
| --- | --- | --- | --- |
| `agents.create` | create / save | 创建隐藏子会话或顶层会话 | `create-failed` / `save-failed` |
| `agents.resume` | ensureChildAgent | 冷恢复旧子会话 | 回退 `resolveAgent`，再失败 `child-unavailable` |
| `agent.followup` | prompt / handoff | 发送用户消息或唤醒主会话 | `child-unavailable` / `parent-unavailable` |
| `agent.cancel` | stop | 停止生成 | `stop-failed` |
| `session.snapshotEvents` | create / save | 读取 durable 历史 | `parent-unavailable` / `save-failed` |
| `session.append` | descriptor / inform | 追加 descriptor 或 handoff | 2.5.2 排队时 setImmediate + 重查 + 3×60ms 重试 + 审计 |
| `sessionPersistence.open` | save 回退 | 刷新/重启后读子会话日志 | `save-failed` |
| `sessionTitle.rename` | create / save | `Side: …` / `Side chat` | warn，不阻断 |
| `presets.resolve` | create / save | 解析父/子 preset | `create-failed` / `save-failed` |
| `workspace.attachSession` | save | 把保存会话挂到工作区 | warn，不阻断 |
| `attachments.admit*` | prompt | 图片/文件附件准入 | `attachment-rejected` |
| `tools.guard` / `tools.restrict` | guard | 只读边界 | 拒绝并写日志 |
| `tools.definitions(agent)` | 2.0.1 修复 | 取子会话可见工具视图 | 回退为空并隐藏 read |
| `modelCatalog` | models | 模型列表 | 回退继承模型 |
| `ctx.sessions.list` | createHostChatTitle | 让 tab 标题跟随子会话实时 title | 回退 tab.title，再回退本地化 `Side chat` |
| `sidebarRight.openResource` / `uiWorkspace.openSession` | client | 打开子会话/保存会话 | 显示错误并重试 |

#### 3.3.4 数据格式：种子与 descriptor

**种子（seed）**是“主会话在创建那一刻的完整事件数组 + 补齐的结束标记”。它有三个特点：

- **完整**：不截断、不摘要、不丢工具结果；长会话的种子可能很大。
- **自洽**：每个 tool call 都有 result（或明确的 unknown/not started）；每个 step/turn 都有 end。
- **只读一次**：创建后父会话继续演进，子会话不会自动增量同步；它从快照点开始独立生长。

**descriptor** 是子会话的“出生证明”：

```json
{
  "version": 3,
  "mode": "continuable",
  "provider": "side-discussion",
  "label": "Side: 这个模块的调用链是什么",
  "agentProvider": "…",
  "agentModel": "…"
}
```

它决定了：

- 这是一条可继续的侧边对话，而不是普通子代理；
- 只读 guard 可以通过 descriptor 识别它；
- 标题与来源可被 UI/宿主读取；
- 版本号用于未来兼容（当前为 3）。

### 3.4 数据架构

#### 3.4.1 数据架构图

```mermaid
flowchart LR
    subgraph S["① 源数据"]
        direction TB
        S1["主会话事件日志<br/>完整 durable history"]
        S2["主会话实时状态<br/>进行中回合"]
        S3["用户输入<br/>文本 / 附件 / 引用 segments"]
        S4["宿主配置<br/>preset / model / workspace"]
    end

    subgraph T["② 加工"]
        direction TB
        T1["snapshotEvents()<br/>读取快照"]
        T2["openTurnClosers()<br/>冻结进行中回合"]
        T3["buildSeed()<br/>完整种子"]
        T4["descriptor<br/>version 3 · continuable"]
        T5["保存：重建 seed<br/>顶层会话"]
        T6["handoff：确认 + 意图<br/>结构化消息"]
        T7["排队 append<br/>setImmediate · 3×60ms"]
        T8["在途 continue 记录<br/>parent+handoff · 10min"]
    end

    subgraph C["③ 侧边对话数据"]
        direction TB
        C1["隐藏子会话<br/>origin=subagent + parentSession"]
        C2["继承历史 + 自有回合<br/>firstOwnTurn"]
        C3["草稿 segments / 附件<br/>localStorage / 内存"]
    end

    subgraph O["④ 输出"]
        direction TB
        O1["保存的顶层会话<br/>Side chat"]
        O2["主会话 handoff 消息<br/>durable / 可唤醒"]
        O3["审计日志<br/>guard / handoff"]
    end

    S1 --> T1 --> T2 --> T3
    S2 --> T2
    T3 --> C1
    T3 --> T4
    T4 --> C1
    S3 --> C1
    S4 --> C1
    C1 --> C2
    C3 --> C1
    C1 --> T5 --> O1
    C1 --> T6
    T6 --> O2
    T6 --> T7 --> O2
    T6 --> T8
    C1 --> O3
    T6 --> O3
    T7 --> O3
```

**数据流解释**：

1. **创建**：父会话日志 + 实时状态 → 快照 → 补结束标记 → 种子 → 子会话；descriptor 追加在种子之后。
2. **续聊**：用户输入（含引用 segments）+ 附件 → 子会话；只写子会话，不写父会话。
3. **保存**：子会话日志 → 重建种子 → 新顶层会话；不带父指针。
4. **回传**：用户确认 → 结构化消息 → 父会话日志；inform 不唤醒，运行中先排队、回合结束后 append；continue/delegate/ask 唤醒，运行中进 inbox。2.5.2 的排队 append 用 `setImmediate` 逃出宿主发布窗口；并用 10 分钟 TTL 的在途记录对同一 handoff 的 continue 去重。
5. **审计**：guard 拒绝、handoff 意图、排队 append 只写元数据到临时日志；append 成功/失败都有 `stage:'append'`。

#### 3.4.2 数据实体

| 实体 | 关键字段 | 存储位置 | 说明 |
| --- | --- | --- | --- |
| 主会话 | `sessionId`、事件日志、header | DSH session store | 父会话；创建时只读 |
| 隐藏子会话 | `sessionId`、`parentSession`、`inheritedEventCount`、descriptor | DSH session store | `origin=subagent`；可冷恢复 |
| 保存的顶层会话 | 新 `sessionId`、seed、`agentPreset` | DSH session store | 无 parent/origin；标题 `Side chat` |
| handoff 消息 | `source.handoff*` 字段、正文 | 主会话事件日志 | durable；卡片按 `handoffParent` 归属 |
| children 映射 | `child → {parent, firstOwnTurn}` | localStorage | 用于显示入口/保存按钮/折叠边界 |
| 草稿 | `child → {v:2, segments}`（text/quote 混排） | localStorage | 50 条 / 256K / 1M 上限；旧纯文本自动迁移 |
| 引用 | 草稿里的 `quote` segment | localStorage（随草稿） | 最多 8 条，每条 8000 字，总量 64000 字 |
| 附件暂存 | `child → attachment[]` | 内存 | 最多 20 个暂存；composer 上限 8 |
| 回传运行态 | `handoffId`、`parentSessionId`、排队订阅/`until` | Host 内存 | 2.5.2：排队 append + `pendingContinues`；重启丢失；TTL 10 分钟 |
| 可编辑集合 | `childId` | Host 内存 | 重启后失效，恢复只读 |
| 审计日志 | 时间、会话、工具/意图、`stage:'append'`、结果 | `%TEMP%` | 不记录正文 |

#### 3.4.3 生命周期

| 数据 | 刷新页面后 | 重启 DSH 后 | 清理方式 |
| --- | --- | --- | --- |
| 父会话日志 | 保留 | 保留 | 删除主会话 |
| 子会话日志 | 保留 | 保留 | 随会话存储；保存后可保留 |
| 保存的顶层会话 | 保留 | 保留 | 像普通会话一样删除 |
| children 映射 | 保留 | 保留 | `localStorage.removeItem('dsh.side-discussion.v1.children')` |
| 草稿（含引用） | 保留 | 保留 | `localStorage.removeItem('dsh.side-discussion.v1.drafts')` |
| 附件暂存 | 丢失 | 丢失 | 关闭页面即清 |
| 回传排队/在途 continue | 丢失 | 丢失 | 回合结束/落日志/10 分钟 TTL/卸载清理 |
| 可编辑状态 | 丢失（刷新时撤销，尽力而为） | 丢失（恢复只读） | 重新点徽标 |
| 卡片正文展开状态 | 丢失（默认隐藏） | 丢失 | 重新点“显示正文” |
| 审计日志 | 保留 | 保留 | 系统临时目录清理 |

**存储键**：

- `dsh.side-discussion.v1.children`：`{ [childSessionId]: { parentSessionId, firstOwnTurn } }`，最多 100 条。
- `dsh.side-discussion.v1.drafts`：`{ [childSessionId]: {v:2, segments} }`；最多 50 条，单条 262144 字符，总量 1048576 字符；旧纯文本值自动迁移。

#### 3.4.4 时序：创建与首问

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant UI as 主会话 UI
    participant CL as client.js
    participant H as Host index.js
    participant S as sessions
    participant A as agents
    participant CH as 隐藏子会话
    U->>UI: 点击“侧边对话”
    UI->>CL: entry 点击
    CL->>H: POST create {parentSessionId, text:""}
    H->>S: snapshotEvents(parent)
    S-->>H: durable events
    H->>H: buildSeed + openTurnClosers
    H->>A: create({sessionId, seed, meta, agentOptions})
    A->>CH: 建立子会话
    H->>CH: append(subagent/descriptor)
    H-->>CL: {childSessionId, parentSessionId, mode, firstOwnTurn}
    CL->>UI: 打开子会话聊天 tab
    Note over H,S: 创建阶段不向父会话写消息、不触发回合
    U->>CH: 首问
    CL->>H: POST prompt {childSessionId, parentSessionId, text}
    H->>A: followup(text)
    A-->>CH: 流式回复
    H->>CH: rename("Side: 首行")
```

**关键点**：

- 创建与首问是两次请求：入口只建空线程，首问才触发模型；这样入口打开速度快，也允许用户先看继承历史。
- 创建只读父会话；`note` 明确标注不写父会话。
- 首问后标题才变成 `Side: …`，此前是 `Side: New thread`。

#### 3.4.5 时序：保存

```mermaid
sequenceDiagram
    participant U as 用户
    participant CL as client.js
    participant H as Host
    participant A as agents
    participant P as sessionPersistence
    participant W as workspace
    participant T as 顶层会话
    U->>CL: 点击“保存为顶层会话”
    CL->>H: POST save {childSessionId, parentSessionId}
    H->>A: 取 live child
    alt live child 存在
        H->>H: snapshotEvents(child)
    else 内存镜像可用
        H->>H: childSnapshots
    else 刷新/重启后
        H->>P: open(childId, 'read')
        P-->>H: 持久日志
    end
    H->>H: buildSeed()
    H->>A: create({seed, isSeeded, 无 parent/origin})
    A->>T: 顶层会话
    H->>W: attachSession
    H->>T: rename("Side chat")
    H-->>CL: {sessionId}
    CL->>U: 打开保存的会话
```

**关键点**：

- 三级回退是 2.3.3 的核心修复：刷新/重启后内存镜像没了，仍能从持久日志保存。
- 新会话没有 `parentSession` / `origin`，所以它是普通顶层会话，可编辑、可继续、可分享。
- 保存不会删除原子会话；原线程仍可继续。

#### 3.4.6 时序：回传

```mermaid
sequenceDiagram
    participant U as 用户
    participant CL as client.js
    participant H as Host
    participant P as 主会话 Agent
    participant L as 主会话日志
    U->>CL: 在侧边对话点“回传到主会话”
    CL->>CL: 选择意图 + 摘要 + 勾选确认
    CL->>H: POST handoff {childSessionId, parentSessionId, intent, content, summary, confirmed:true}
    H->>H: 校验 confirmed / content
    alt intent = inform
        alt 主会话空闲
            H->>L: append(user/message, durable)
        else 主会话运行中
            H->>H: 订阅 turn/end
            H->>H: setImmediate 逃出宿主发布窗口
            H->>H: 复查运行中；必要时等下一个 turn/end
            H->>L: append(user/message)（失败 3×60ms 重试 + 审计）
        end
        Note over P,L: 不唤醒主会话
    else continue / delegate / ask
        H->>P: followup(handoff)
        P-->>L: 新回合
    end
    H-->>CL: {handoffId, intent, queued, woke}
    CL->>U: 卡片 / 已发送提示
```

**关键点**：

- `inform` 是唯一“写完不叫醒”的意图；它适合“记一笔，稍后我自己看”。
- `continue / delegate / ask` 会唤醒主会话，因此确认框是必须的。
- 主会话运行中时，四种意图都可能排队；`queued:true` 表示已受理、等回合结束，**不表示已落库**。
- 2.5.2 修复了运行中 inform 的静默丢失：旧实现在 `turn/end` 观察者里同步 append，落在宿主发布窗口内会被拒绝；现在 `setImmediate` 逃出窗口、重查运行中并有限重试，成功/失败都写 `stage:'append'` 审计。
- 2.5.2 的 `pendingContinues` 覆盖“continue 已发起但还没落日志”的窗口：同一 `handoffId` 的第二次请求直接 409，落日志后交给原 `handoffRef` 扫描；客户端把 409 当“已继续”。
- 2.5.2 还给同一 handoff 的 continue 加了进程内在途记录（10 分钟 TTL）：重复请求 `409 already-active`，客户端把卡片直接置完成，不重复唤醒。
- 卡片由主会话消息流渲染；继承历史里的异会话 handoff 整行隐藏，避免误操作。

#### 3.4.7 只读拦截流程

```mermaid
flowchart TD
    A["侧边对话发起工具调用"] --> B{"isSideChatAgent?<br/>origin=subagent + parentSession"}
    B -- 否 --> X["正常执行"]
    B -- 是 --> C{"editableChildren 包含该 child?"}
    C -- 是 --> X
    C -- 否 --> D{"工具在 READ_ONLY_TOOLS 白名单?"}
    D -- 是 --> X
    D -- 否 --> E["拒绝：只读边界<br/>写 guard 审计日志"]
    E --> F["提示：可保存为顶层会话<br/>或让主会话执行"]
```

**关键点**：

- 识别优先看 `header.origin === 'subagent'` 且有 `parentSession`，再看 descriptor 的 `provider === 'side-discussion'`；两者覆盖活会话与冷恢复。
- 拒绝发生在 Host 的工具 guard，不在提示词里；模型即使“想写”也执行不了。
- 白名单是显式集合：新工具默认拒绝，升级 DSH 后需要按需补充。
- 编辑例外只对当前 child 生效，且不持久化。

### 3.5 关键设计决策

| 决策 | 备选 | 选择与理由 | 代价 |
| --- | --- | --- | --- |
| 自持隐藏运行时 | 托管 subagent | 托管会产生 `subagent-settled` 并回收激活；自持才能“活着但安静” | 自己维护 composer、保存、回传、guard |
| 隐藏子会话 | 直接建顶层会话 | 顶层会进入会话列表，污染主线；隐藏才能“用完再决定” | 不能直接编辑，需要保存 |
| 默认只读 | 默认可写 | 旁支对话的主要风险是误改工作区；只读是安全默认 | 需要编辑时多点一次并确认 |
| inform 不唤醒 | 所有回传都唤醒 | 用户需要“记一笔但不打断”的选项 | 用户要自己回主会话继续 |
| 自定义 composer | 复用宿主 composer | 宿主 composer 绑定当前会话，无法定向子会话；也需要额外控件 | 需要跟随宿主主题/布局维护 |
| 行内 contenteditable 引用 | 顶部引用卡片 / 原生 Lexical | chip 与正文同流、与宿主 `QuotePreview` 同构；textarea 无法内嵌富文本 | 依赖 Selection/Range 与浏览器 contenteditable 行为；需原子性守卫 |
| 草稿 segments 化 | 只存纯文本 | 引用与正文必须交错保存，纯文本无法区分；旧文本按单段迁移 | 序列化与插入逻辑更复杂 |
| 运行中入口回退 dock | 只保留动作行入口 | 主会话运行时动作行不显示，dock 保证入口始终存在 | 入口位置随运行状态变化，需要唯一性测试 |
| tab 标题实时读 session | 依赖宿主 tab 初始 label | 宿主把 `subagentchat` tab 标题固化在打开时；只有订阅 session 列表才能跟随首问更新 | 依赖 `sidebar.right.pane.tab.title` 与 host tab id，宿主改 id 会回退静态标题 |
| 保存只算自有消息 | 只看事件数组长度 | child 日志天然含 seed，用长度判断会把纯继承历史当内容；按 `session/end-seed` 后的自有消息判断才符合“可保存”的语义 | 需要扫描事件找边界，空线程会多一次 409 |
| 排队 append 逃出发布窗口 | 观察者里同步 append | 宿主 `Session.commit()` 发布期间禁止重入 append，同步写会被拒；`setImmediate` + 重查 + 重试才能可靠落库 | 多一层异步/重试逻辑，`queued` 与“已落库”不再同义 |
| 在途 continue 记录 | 只靠落日志后扫描 | `followup` 运行中只进宿主 inbox、未落日志，只扫日志挡不住第二次；进程内 Map 才能在排队期去重 | 10 分钟 TTL、重启丢失；仍需日志扫描兜底 |
| 草稿存 localStorage | Host 存储 / 不存 | composer 切 tab 会卸载；localStorage 简单、无需 Host 路由 | 受浏览器配额与清理策略影响 |
| CSS 折叠继承历史 | 宿主 API 隐藏 | DSH 没有“隐藏前 N 个回合”的公开 API | 依赖 `data-chat-turn` DOM 标记 |
| handoff Level 2 | Level 1/3 | Level 2 足以表达意图、来源、确认与卡片；2.5.2 补进程内在途幂等，但不做 Level 3 的 ack/撤销/跨进程幂等 | 没有回执、撤销、跨进程幂等；排队/在途状态重启即失效 |
| descriptor 追加在种子后 | 放在种子前/中间 | 历史 API 校验 descriptor 序号不早于 `inheritedEventCount` | 追加顺序必须严格，且只追加一次 |
| 保存是复制 | 移动/ fork | DSH 没有公开 fork；复制不破坏原子会话 | 两个会话不会自动同步 |

### 3.6 安全模型

**信任边界**：

- 单用户桌面应用；插件运行在与 DSH 相同的本机环境。
- 渲染进程通过本机 HTTP 调用 Host；Host 依赖 DSH 的 `requestRejection` 做认证/拒绝。
- 没有外部服务、没有云同步；附件路径与草稿都在本机。

**控制措施**：

| 控制 | 实现 | 作用 |
| --- | --- | --- |
| 路由只收 POST | `webServer.register` + 方法检查 | 降低 CSRF/误用面 |
| 请求体上限 | 16 MiB | 防止超大 payload |
| 确认标志 | `confirmed:true`（编辑/回传/继续） | 把危险动作变成显式动作 |
| 只读 guard | 根 guard + scoped restrict | 即使 UI 被绕过也无法写 |
| 审计 | guard/handoff/append 日志 | 事后定位，包括排队投递失败 |
| 不记正文 | 日志只写元数据 | 降低泄露面 |

**残余风险**：

- **确认是 UX 边界，不是密码学证明**：同一用户/同一进程可以构造请求；产品假设是单用户桌面，不是多租户。
- **只读不等于“不读取敏感文件”**：`read` 仍在白名单内；用户应避免把不该给模型看的路径放进上下文。
- **提示注入**：侧边对话可能读到恶意内容并尝试写；guard 会拒绝，但模型仍可能输出误导性建议。
- **localStorage 同源可读**：草稿与 children 映射对本机同源页面可见；不要在里面放密钥。
- **contenteditable 选区边界**：chip 是原子行内对象，但输入法、粘贴或浏览器扩展仍可能制造异常选区；2.5.1 用 `quoteChipOf`、插入位置修正与 Backspace 守卫收敛，L7 覆盖。
- **排队 append 重试耗尽**：2.5.2 用 `setImmediate` + 3×60ms 重试降低丢失概率，但宿主若持续拒绝，仍会以 `stage:'append', ok:false` 记录并告警；这不是“绝对送达”保证。
- **在途 continue 只在进程内**：`pendingContinues` 的 10 分钟 TTL 覆盖运行中排队窗口，但重启/多进程/多窗口不共享；跨进程幂等仍不做。
- **tab 标题依赖宿主 id**：`createHostChatTitle` 依赖 `sidebar.right.pane.tab.title` 与 `@deepseek-ai/dsh-client-ui-subagent`；宿主改 id/槽位时会回退到 tab 原始标题，不影响主功能。
- **保存的会话是副本**：保存后原线程与新会话可能分叉；不要把“保存”当“同步”。

### 3.7 兼容与扩展

**与 Better Sidebar 共存**：

- 侧边对话用宿主原生 `sidebarRightTabs` kind，不接管 `files`、guide 或 Better Sidebar 的 `sidechat`。
- 标题统一 `Side: ` 前缀，配合 Better Sidebar 对侧边对话的识别。
- 启动后 20 秒内监听新出现的 Better Sidebar 任务/子代理 tab，若被误判就关闭并聚焦回来。
- 用户同时打开两边的侧边对话时，它们是独立线程，不共享 composer/草稿。

**与内置 subagent 的关系**：

- 子会话 `origin=subagent` 是为了复用宿主的子会话存储与恢复能力，但**不经过 subagent manager**，所以没有 settlement 通知。
- 侧边对话不能再开侧边对话：入口在 subagent 会话中不显示，避免无限嵌套。

**与宿主 tab 标题的关系**：

- 2.5.1+ 注册 `sidebar.right.pane.tab.title`，用 `HOST_CHAT_ID` 只接管宿主 `subagentchat` 的标题；其他 tab 不碰。
- 标题读取 `ctx.sessions.list` 里的实时 `title`，所以首问后 `Side: New thread` 会变成 `Side: <首问>`，历史线程重开也能显示正确标题。
- 这是纯展示层增强：解析失败、session 不在列表或宿主没有该槽位时，回退到 tab 自带的 `title`，再回退本地化 `Side chat`；不会阻断打开或发送。

**扩展点**：

| 想扩展 | 改哪里 | 注意 |
| --- | --- | --- |
| 新增只读工具 | `READ_ONLY_TOOLS` | 只加真正只读的工具；新工具默认拒绝 |
| 新增回传意图 | `HANDOFF_INTENTS` + UI 下拉 + 文案 | 明确是否唤醒主会话 |
| 新 descriptor 字段 | `createThread` 的 descriptor + 版本号 | 保持向后兼容；旧线程要能读 |
| 新客户端控件 | 宿主插槽 + `client.js` | 注意 composer 卸载与主题 |
| 改 tab 标题 | `createHostChatTitle` + `sidebar.right.pane.tab.title` | 只接管 `HOST_CHAT_ID`；回退 tab.title |
| 改回传排队/幂等 | `queueHandoff` / `pendingContinues` | 保持 `stage:'append'` 审计；TTL 与卸载清理 |
| 新存储 | Host 路由或 localStorage | 想清楚刷新/重启后的生命周期 |
| 新宿主版本 | 升 `engines.dsh` + 回归 A–L | 重点看 `data-chat-turn`、tab.title 槽位与工具 API |

---

## 4. 使用说明

### 4.1 总体说明

**一句话**：在主会话里点“侧边对话”，问一个不想污染主线的旁支问题；需要时把整段线程保存为顶层会话，或把结论确认后回传主会话。

#### 4.1.1 功能全景

| 想做什么 | 从哪里开始 | 你会得到 | 是否持久 |
| --- | --- | --- | --- |
| 旁支提问，不污染主线 | 主会话动作行“侧边对话”；运行中看输入框上方 | 一条隐藏子会话，继承完整上下文 | 是（子会话日志） |
| 看主会话之前发生了什么 | 侧边对话“历史” | 展开继承的工具/图片/回合 | 是（来自父会话） |
| 让侧边对话临时改文件 | 只读徽标 → 确认 | 仅当前线程可编辑 | 否（重启恢复只读） |
| 带截图/PDF/日志提问 | composer 附件/拖放 | 图片理解或文件只读路径 | 附件仅内存 |
| 引用某段原话 | 选中文本 → Quote text | 插入光标的行内 chip，发送为引用块 | 是（随草稿 segments） |
| 保留没发完的草稿 | 自动 | 切 tab/刷新后恢复 | 是（localStorage） |
| 把线程变成正式会话 | “保存为顶层会话” | 标题 `Side chat` 的可编辑会话 | 是 |
| 把结论交回主线 | “回传到主会话” | 带意图/摘要/确认的 handoff | 是（主会话日志） |
| 并行做几个方案 | 多开侧边对话 | 每条线程独立模型/历史 | 是（各自日志） |
| 换模型/推理强度 | composer 下拉 | 下一轮生效 | 是（子会话 header） |

#### 4.1.2 界面地图

| 位置 | 元素 | 说明 |
| --- | --- | --- |
| 主会话最新 assistant 消息下方 | `侧边对话` | 最常用入口；只在最新一条消息且主会话空闲时出现 |
| 主会话输入框上方（空白或运行中） | `侧边对话` | 没有 assistant 消息，或主会话正在生成时的兜底入口 |
| 右侧边栏 `+` 菜单 | `开启侧边对话` | 从侧边栏直接开一条 |
| 侧边对话页顶部 | `Side: …` 标题 | 首问后自动命名 |
| 右侧边栏子会话 tab | `Side: …` 标题 | 2.5.1+ 跟随首问实时更新；旧版本可能显示 `session-…` |
| 输入框左侧 | `只读` / `可编辑` 徽标 | 点击切换；默认只读 |
| 输入框左侧 | `历史` | 显示/折叠继承历史 |
| 输入框左侧 | `保存` | 保存为顶层会话 |
| 输入框底部 | 附件、行内引用、模型、思考强度、发送/停止 | 自定义 composer（contenteditable） |
| 侧边对话最新 assistant 消息下方 | `回传到主会话` | 汇总本页回复并打开对话框 |
| 主会话消息流 | handoff 卡片 | 显示摘要、继续、打开侧边对话、显示/隐藏正文 |

#### 4.1.3 快速开始（6 步）

1. 打开一个主会话，等它至少有一条 assistant 回复。
2. 在最新回复下方点 **侧边对话**。会立即出现一条 `Side: New thread` 的隐藏线程。
   - 如果主会话正在生成，入口会在输入框上方（dock），点它即可；运行结束后入口自动回到动作行。
3. 在底部输入框问第一个问题，按 **Enter** 发送（**Shift+Enter** 换行）。首问后，会话标题与右栏 tab 标题都会变成 `Side: <首行>`（2.5.1+）。
4. 需要看主会话之前的内容，点 **历史**；需要改文件，点 **只读** 并确认。
5. 想留下成果，点 **保存**；想交回主线，在侧边对话最新回复下方点 **回传到主会话**。
6. 关闭 tab 前，先确认是否需要保存；当前版本没有“侧边对话历史列表”。

#### 4.1.4 四个概念

| 概念 | 是什么 | 不是什么 |
| --- | --- | --- |
| 主会话 | 你正在工作的原始会话 | 不会被侧边对话自动改写 |
| 侧边对话 | 从主会话快照长出的隐藏子会话 | 不是新窗口，也不是托管子代理 |
| 保存的会话 | 侧边对话的完整副本，顶层可编辑 | 不是原子会话的“移动” |
| handoff | 一条带意图/摘要/确认的主会话消息 | 不是自动回传，也不是 A2A 协议 |

#### 4.1.5 第一次使用检查清单

- [ ] 插件已启用，DSH 版本 ≥ 0.2.2-rc.5。
- [ ] 主会话有至少一条 assistant 回复，能看到“侧边对话”。
- [ ] 打开后能看到 `Side: New thread`，输入框可输入。
- [ ] 只读徽标显示“只读”；让侧边对话写文件会被拒绝。
- [ ] 问一个主会话里出现过的问题，确认它继承了上下文。
- [ ] 点“保存”，确认出现 `Side chat` 顶层会话。
- [ ] 点“回传到主会话”，确认对话框默认未勾选，无法直接发送。

### 4.2 分功能操作

#### 4.2.1 安装与启用

| 方式 | 步骤 | 适用 |
| --- | --- | --- |
| 市场安装 | DSH → Plugins → 搜索 **Side chat** → 发布者 **Zaljun** → Install → 重启/刷新 | 普通用户 |
| npm 安装 | Plugins → Add plugin → 输入 `@j3s5i3/dsh-side-chat` → 安装 | 已发布版本 |
| 本地开发 | `link:<本仓库路径>` 加入插件列表 → 重启 DSH | 开发/调试 |

注意：

- 裸名 `dsh-side-chat` 属于另一个项目，必须用 scoped 名 `@j3s5i3/dsh-side-chat`。
- 安装/升级后如果入口没出现，先完全重启 DSH，再检查插件是否启用。
- 本地 `link:` 方式修改代码后需要重启或按宿主的热更新方式刷新。

#### 4.2.2 打开侧边对话

**方式 A：主会话动作行（空闲时）**

1. 在主会话里完成至少一轮对话。
2. 找到最新 assistant 回复下方的动作行。
3. 点 **侧边对话**。入口在分支控件左侧。
4. 侧边栏出现 `Side: New thread` 的聊天页。

> 主会话正在生成时，动作行入口会暂时隐藏，改用下面的 dock 入口；运行结束后自动恢复。

**方式 B：空白会话或运行中**

1. 新建一个还没有 assistant 回复的会话，或让主会话保持生成中。
2. 输入框上方会出现 **侧边对话**（dock 入口）。
3. 点击后同样创建空线程。

**方式 C：侧边栏**

1. 打开右侧边栏，点 `+`。
2. 选择 **开启侧边对话**。
3. 插件会创建线程并用替换 tab 的方式打开，不叠加 guide 页。

**行为说明**：

- 点击即建线程，不再先跳“在这里问一个侧边问题”的 guide 页。
- 首问发送后，右栏 tab 标题会从 `Side: New thread` 更新为 `Side: <首问>`（2.5.1+）。它读取子会话的实时 title，不依赖 tab 打开时的初始 label；解析失败时回退静态标题。
- 父会话正在生成时也可以创建；入口自动回退到输入框上方，运行结束后恢复动作行，任意时刻只有一个入口。
- 快照会包含当前进度，进行中的回合被冻结为 `interrupted`。
- 父会话没有历史时，侧边对话从空白开始，不报错。
- 侧边对话里不能再开侧边对话；入口在 subagent 会话中不显示。
- 每条主会话可以开多条侧边线程，彼此独立；子会话数量受宿主上限约束。

#### 4.2.3 首问、继续与停止

1. 在底部输入框输入问题。
2. **Enter** 发送；**Shift+Enter** 换行；输入法组合状态下的 Enter 不会误发。
3. 发送后按钮变为 **停止**；点停止会取消当前生成。
4. 停止后输入框恢复，可以继续问；线程不会丢。
5. 首问发送后，标题从 `Side: New thread` 变为 `Side: <问题首行>`；右栏 tab 标题同步更新（2.5.1+）。
6. 如果首问失败，气泡会显示错误；修正后重发即可。

注意：

- 侧边对话的 composer 是自定义的，快捷键与主会话基本一致，但没有“Ctrl/Cmd+Enter 发送”。
- 生成中仍可切换模型/强度，但通常下一轮才生效。
- 停止是取消当前回合，不是删除线程。

#### 4.2.4 继承历史

**默认**：打开侧边对话时，继承自主会话的回合是折叠的，只显示侧边对话自己的回合，避免长历史刷屏。

**操作**：

1. 点输入框左侧 **历史**。
2. 按钮变为 **折叠**，继承回合展开；再点一次收起。
3. 折叠边界是 `firstOwnTurn`：它之前的回合属于主会话，之后属于侧边对话。

注意：

- 继承历史包含工具调用、工具结果、图片等；不一定每条都适合阅读。
- 如果 DSH 升级后“历史”按钮无效，通常是 `data-chat-turn` DOM 标记变化，需要更新插件。
- 折叠只影响显示，不影响模型上下文；模型仍然能看到完整种子。

#### 4.2.5 只读与临时编辑

**默认只读**：

- 徽标显示 **只读**。
- 侧边对话可以 `read` / `grep` / `glob` / 搜索 / 读图片 / 用 skill / 提问 / 渲染 UI。
- 不能 `edit` / `write` / `bash` / `terminal` / 发消息 / 开子代理 / 改日程 / 改任务 / 改 goal / 写 Office 文件等。

**临时开启编辑**：

1. 点 **只读** 徽标。
2. 宿主弹出确认：允许这个侧边对话编辑文件/运行命令吗？
3. 确认后徽标变为 **可编辑**；只对当前线程生效。
4. 再点一次可恢复只读；刷新或关闭页面也会尽力撤销编辑权限，重启/重载插件一定恢复只读。

注意：

- 编辑权限**不持久化**：刷新/关闭页面时尽力撤销；重启 DSH 或重载插件后一定回到只读。
- 保存出来的顶层会话不受此限制，它本来就是可编辑的。
- 只读拒绝会写 `%TEMP%\dsh-side-discussion-guard.log`，可用于排查“为什么它不能写”。
- 只读是 Host 强制，不是提示词；模型无法绕过。

#### 4.2.6 模型与思考强度

1. 在 composer 底部点 **模型** 下拉。
2. 选择模型；如果该模型提供推理强度，旁边出现 **思考强度** 下拉。
3. 选择强度后，下一轮使用新设置。
4. 没有模型目录时，只显示继承自主会话的模型；不会伪造列表。

注意：

- 模型目录来自 `sessionController.modelCatalog()`；目录不可读时自动回退。
- 图片理解需要多模态模型；纯文本模型看不到图片内容。
- 切换模型不会重建线程，历史仍保留。
- 模型/强度记录在子会话 header，冷恢复后仍沿用。

#### 4.2.7 附件

**添加**：

- 点 composer 的附件按钮；或把文件拖到侧边对话面板任意位置。
- 图片与普通文件都支持；一次最多 **8 个**。

**发送后**：

- 图片走 `admitPromptContent`，作为多模态内容进入本轮。
- 普通文件走 `admitEncodedFile`，以只读路径暴露给模型；模型需要 `read` 才能看内容。
- 附件只在内存暂存；切 tab 通常保留，刷新/重启丢失。

注意：

- 请求体上限 16 MiB；超大文件会被拒绝。
- 附件不是“上传到云端”，只是把本地路径/内容交给当前会话。
- 发送失败会提示 `attachment-rejected`；减少数量或换小文件。
- 纯附件消息的标题可能是 `Side: Image`。

#### 4.2.8 引用

引用是**行内 chip**，与正文在同一个 contenteditable 编辑器里混排，不是输入区顶部的独立卡片。

1. 在任意消息里选中一段文本。
2. 使用宿主的 **Quote text** 动作。
3. 引用会插到当前光标处：`“` 字形 + 蓝色单行省略 + hover 显示 `×`；没有光标时追加到末尾。
4. 可以继续输入、再选一段、再引用；chip 与正文可以交错，最多 **8 条**。
5. 每条最多 **8000 字**，全部引用合计最多 **64000 字**；超出会截断/拒绝。
6. chip 是原子对象：chip 内部不能输入；在 chip 边界按 **Backspace** 会整块删除；点 `×` 也可移除。
7. 发送时按宿主 `serializeDraftPrompt` 规则序列化：首尾 trim、引用之间空行、每个引用逐行加 `> `；消息里渲染为原生引用块。
8. 引用随草稿保存到 localStorage（`segments`），切 tab/刷新后恢复；发送成功才清。

注意：

- 引用是“片段”，不是整条消息；需要整条消息时直接让模型看历史。
- 如果宿主没有 Quote text 动作，可以手动复制粘贴。
- 2.4.1 的“输入区顶部引用卡片”是旧实现；2.5.0 起统一为行内 chip，旧纯文本草稿会自动迁移。
- chip 后输入的文字应保持默认色。如果看到蓝字串到正文，删掉该 chip 重新引用；2.5.1 已修复新输入的串色。
- 输入框 busy（正在发送/停止中）时不插入引用；等当前操作结束再试。

#### 4.2.9 草稿

- 输入内容（文字 + 引用 segments）自动保存到 localStorage，按 child 隔离。
- 切 tab、刷新页面后恢复；发送成功后清除。
- 旧版纯文本草稿会自动迁移为单个 text segment，不丢失。
- 引用随草稿一起持久化；附件不持久化（仅内存）。
- 上限：50 条线程、单条 262144 字符、总量 1048576 字符；引用 8 条/8000 字/总量 64000；超过后按最近使用淘汰。
- 保存/回传不会清草稿；只有成功发送才清。

注意：

- 浏览器隐私模式、清理站点数据、localStorage 配额不足可能导致草稿丢失。
- 草稿只在本机，不跟随账号同步。
- 不要在草稿里放密钥；同源页面可读。
- 2.5.0 起草稿结构为 `{v:2,segments}`，不要手工改 localStorage 里的旧格式。

#### 4.2.10 保存为顶层会话

1. 在侧边对话里完成内容。
2. 点输入框左侧 **保存**。
3. 按钮变为 **正在保存…**；成功后自动打开新会话。
4. 新会话标题为 **Side chat**，在工作区中像普通会话一样可编辑、可继续、可删除。

注意：

- 空线程、或只有继承历史而没有任何自己的消息，保存会返回 `409 child-empty`（2.5.1+ 只算自有消息，继承种子不算内容）；先问一句再保存。
- 刷新/重启后仍可保存：Host 会从持久日志重建种子（2.3.3+）。
- 保存是复制：原子会话仍在，原线程可继续。
- 保存的会话没有父指针，不会和原线程自动同步。
- 如果保存后打开失败，会话通常已创建；到会话列表里找 `Side chat`。

#### 4.2.11 回传到主会话

**入口**：侧边对话最新 assistant 回复下方的 **回传到主会话**。

**对话框**：

1. **意图**：仅告知 / 继续处理 / 委托 / 提问。
2. **摘要**：可编辑，默认取最后一条回复的摘要。
3. **正文**：问题 + 回复，可按需编辑。
4. **确认框**：默认未勾选；必须勾选才能发送。
5. 点 **发送**；按钮变为 **发送中…**；成功后提示 **已发送到主会话**。

**四种意图**：

| 意图 | 主会话会怎样 | 适用 |
| --- | --- | --- |
| 仅告知（inform） | 写入一条 durable 消息，**不唤醒** | 记一笔，稍后自己看 |
| 继续处理（continue） | 唤醒主会话，接着处理 | 让主线基于结论继续 |
| 委托（delegate） | 唤醒主会话，按委托执行 | 把后续动作交给主线 |
| 提问（ask） | 唤醒主会话，回答一个问题 | 需要主线确认/补充 |

**卡片**：

- 主会话消息流出现 handoff 卡片，显示摘要、意图、来源。
- **继续处理**（仅 inform）会调用 `handoff-continue`；同一 handoff 只能继续一次，重复会 `409 already-active`。2.5.2 在运行中排队阶段也有进程内在途记录（10 分钟），第二次请求同样被挡住；客户端把 `already-active` 当作已完成，不显示失败。
- **打开侧边对话**跳回原线程。
- **显示正文/隐藏正文**切换原始内容；默认隐藏，避免像用户输入。
- 继承历史里的异会话 handoff 整行隐藏，避免在错误会话里点“继续”。

注意：

- 未勾选确认会返回 `400 confirmation-required`。
- 主会话无法解析/未打开返回 `409 parent-unavailable`；先打开主会话（不要求它正在生成）。
- 主会话正在生成时，回传可能排队；`queued:true` 表示已受理，**不表示已落库**。2.5.2 起，运行中的 inform 会在回合结束后可靠落库（通常 30 秒内出现卡片）；若长时间没有卡片，先查 handoff 日志的 `stage:'append'`，不要连续重发。
- 2.5.2 修复了运行中 inform 的静默丢失：旧实现把 append 放在宿主发布窗口内，会被拒绝且只 warn；现在 `setImmediate` 逃出窗口、重查运行中、失败重试 3×60ms，并在成功/失败时都写 `stage:'append'` 审计。
- `inform` 不唤醒是设计，不是失败；要唤醒请选 continue/delegate/ask。
- 回传审计日志在 `%TEMP%\dsh-side-discussion-handoff.log`，只记元数据；排队 append 另有 `stage:'append'` 行。

#### 4.2.12 多线程、关闭与重开

- 每条主会话可以开多条侧边线程；每条有独立历史、模型、草稿。
- 侧边对话在侧边栏以 tab 形式存在；关闭 tab 不会删除子会话日志。
- **当前版本没有“侧边对话历史列表”**：关闭后不保证能从界面重新打开；重要线程先保存。
- 开始新线程前，建议关闭旧线程 tab，避免 Better Sidebar 误判和资源占用。
- 侧边对话不能再开侧边对话；入口在 subagent 会话中不显示。
- 子会话数量受宿主上限约束；达到上限时创建会失败，先关闭/保存旧线程。

#### 4.2.13 与 Better Sidebar 共存

- 两边的侧边对话是独立功能，可以同时开；互不接管 `files`、guide、`sidechat`。
- 插件用 `Side: ` 前缀和原生 tab kind，减少 Better Sidebar 把子会话误判为任务页。
- 如果仍然出现新任务 tab，插件会在 20 秒内关闭它并聚焦回子会话聊天 tab。
- 建议：升级 Better Sidebar 后跑一遍用例 I；如果任务 tab 反复出现，先关闭旧侧边线程，再开新线程。

#### 4.2.14 快捷键与界面速查

| 操作 | 方式 |
| --- | --- |
| 发送 | Enter（composer） |
| 换行 | Shift+Enter |
| 关闭回传对话框 | Esc（发送中不关闭） |
| 停止生成 | 点 **停止** |
| 展开/折叠历史 | 点 **历史** / **折叠** |
| 切换只读/可编辑 | 点徽标 + 原生确认 |
| 移除引用 | hover chip 点 `×`；或光标在 chip 内/边界按 Backspace 整块删除 |
| 插入引用 | 选中文本 → **Quote text**，插到当前光标 |
| 运行中打开入口 | 主会话生成时用输入框上方的 dock 入口 |
| 移除附件 | 附件缩略图上的 `×` |
| 拖放附件 | 拖到面板任意位置 |
| 回传提交 | 只能点 **发送**，无 Ctrl/Cmd+Enter |

### 4.3 典型场景

**场景 1：主会话在改 bug，侧边查调用链**

1. 主会话继续改代码，不要停。
2. 在主会话输入框上方（运行中 dock 入口）点 **侧边对话**。
3. 问：“`foo()` 的调用链是什么？哪些地方会传 null？”
4. 侧边对话只读地 `read/grep`，给出调用链；主会话不受影响。
5. 如果结论有用，点 **回传到主会话** → **仅告知**，稍后自己看；或 **继续处理** 让主线接着改。

**场景 2：读一份 PDF/日志，不想污染主线**

1. 打开侧边对话，把 PDF 或日志拖进面板。
2. 问：“这份日志里第一次超时发生在哪一行？前后发生了什么？”
3. 模型通过只读路径读取文件；需要图片时用附件按钮添加。
4. 结论用 **保存** 沉淀成 `Side chat` 会话，或 **仅告知** 回传。

**场景 3：两个方案对比**

1. 开两条侧边线程，分别问方案 A/B。
2. 一条选强模型/高强度，另一条选快模型/低强度。
3. 各自独立历史，互不干扰。
4. 需要汇总时，把两条线程分别保存，或把关键结论回传主会话。

**场景 4：把调研交给主会话执行**

1. 侧边对话完成调研，确认结论。
2. 点 **回传到主会话**。
3. 意图选 **委托** 或 **继续处理**，写清摘要与下一步。
4. 勾选确认并发送；主会话被唤醒，按 handoff 继续。
5. 在卡片上可以 **打开侧边对话** 回看原文。

**场景 5：把侧边对话变成正式文档**

1. 侧边对话里完成多轮整理。
2. 点 **保存**，得到 `Side chat` 顶层会话。
3. 在顶层会话里继续编辑、补充、分享；原线程保留作为草稿。

### 4.4 故障排查

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| 看不到“侧边对话”入口 | 插件未启用；DSH 版本过低；当前是 subagent 会话；主会话没有 assistant 回复；主会话运行中动作行入口隐藏 | 启用插件/升级 DSH；换主会话；用空白/运行中的 dock 入口 |
| 点击入口没反应 | 父会话未打开/无法解析；Host 路由失败；子会话达到上限 | 打开主会话再试；看错误提示；关闭旧线程 |
| 打开后没有继承历史 | 父会话本来没有历史；历史被折叠；DOM 标记变化 | 点“历史”；确认父会话有内容；升级插件 |
| 侧边对话不能写文件 | 默认只读 | 点“只读”徽标并确认；或保存后到顶层会话编辑 |
| 点徽标无法切换 | 确认框被取消；Host 拒绝；线程不是当前 child | 重试并确认；刷新；确认 URL 的 child 与 parent |
| 保存报 `child-empty` | 线程还没有自己的消息；只有继承历史（2.5.1+ 继承种子不算内容） | 先问一句再保存；确认不是只打开没发过消息 |
| 保存报错（刷新/重启后） | 旧版本没有持久日志回退 | 升级到 2.3.3+；保持线程打开再试 |
| 保存后找不到会话 | 自动打开失败；标题不是 `Side chat` | 到会话列表搜索 `Side chat` |
| 回传按钮不可用 | 没有可回传的 assistant 回复；不是当前 child | 先让侧边对话回复；确认页面属于当前主会话 |
| 回传报 `confirmation-required` | 没有勾选确认框 | 勾选“我确认…”再发送 |
| 回传报 `parent-unavailable` | 主会话未打开/无法解析 | 打开主会话后重试（不要求正在生成） |
| 回传报 `already-active` | 该 handoff 已经继续过；或 2.5.2 的进程内在途记录仍未落日志 | 不要重复点；卡片会直接置完成；发一条新消息或稍后重试 |
| 运行中发了 inform，回合结束仍无卡片 | 2.5.1 及更早的排队 append 在宿主发布窗口内被拒，只 warn 未落库 | 升级 2.5.2；查 handoff 日志 `stage:'append'`；不要连续重发 |
| 右栏 tab 标题显示 `session-…` | 2.5.1 前 tab 标题不读实时 session title | 升级 2.5.1+；首问后应变为 `Side: …` |
| 卡片不出现 | 旧版本 handoff（2.2.1 前）；不在父会话；继承历史被隐藏 | 重新发一次；到父会话查看；展开历史 |
| 主会话被意外唤醒 | 选了 continue/delegate/ask；或是 1.x 托管线程 | 用 inform；旧线程保存后到顶层继续 |
| 历史折叠无效 | DSH DOM 变化 | 升级插件；临时用滚动查看 |
| 模型列表只有继承项 | 模型目录不可读 | 检查宿主模型配置；重启 |
| 附件发送失败 | 超过 8 个；超过 16 MiB；类型不支持 | 减少数量/压缩文件；换格式 |
| 草稿/引用丢失 | localStorage 被清理/配额不足/隐私模式；旧版引用只在内存 | 升级 2.5.0+；重要内容及时发送或保存；检查站点数据 |
| 引用 chip 不出现 | 宿主没有 Quote text；选中范围跨消息；输入框 busy | 手动复制粘贴；缩小选区；等发送结束 |
| chip 后输入变蓝 / 光标进 chip | 旧版 chip 未原子化；2.5.1 前的问题 | 升级 2.5.1；删除该 chip 重新引用 |
| 侧边对话里开不了侧边对话 | 设计如此，避免嵌套 | 回主会话开新线程 |
| Better Sidebar 弹任务 tab | 子会话被误判 | 20 秒内会自动关闭；关闭旧线程再开 |
| 重启后旧线程不能继续 | 1.x 托管线程；descriptor 缺失 | 升级到 2.0.2+；保存后到顶层继续 |
| 只读日志/回传日志在哪 | `%TEMP%` | `dsh-side-discussion-guard.log`、`dsh-side-discussion-handoff.log` |

### 4.5 限制与注意事项

**数据与生命周期**

- 附件只存在内存，刷新/重启丢失；引用随草稿 segments 持久化，仍受 localStorage 配额/清理影响。
- 草稿存在 localStorage；受配额、隐私模式、清理策略影响。
- 可编辑状态不持久化；重启恢复只读。
- 保存是复制，不是移动；两个会话不会自动同步。
- 保存只认“自己的消息”：空线程或只有继承历史会返回 `child-empty`（2.5.1+）。
- 当前版本没有侧边对话历史列表；关闭 tab 前先保存。

**运行时**

- 创建/回传要求父会话可用（存在且未关闭），不要求它正在生成；父会话关闭会 `parent-unavailable`。
- 主会话运行中的 inform 是“排队投递”，不是立即落库；`queued:true` 只代表受理，回合结束后才写。
- 子会话数量受宿主上限约束；达到上限需关闭/保存旧线程。
- 侧边对话不能再嵌套；入口在 subagent 会话中不显示。
- 旧 1.x 托管线程仍有 settlement/回收限制；建议保存后到顶层继续。

**模型与附件**

- 模型目录不可读时只保留继承模型。
- 图片理解依赖多模态模型。
- 普通文件以只读路径暴露，模型需要 `read` 才能看内容。
- 请求体上限 16 MiB；附件上限 8 个。
- 引用上限 8 条、每条 8000 字、总量 64000 字；超出会截断/拒绝。

**回传**

- 只做 Level 2：意图 + 卡片 + 来源；2.5.2 增加进程内在途幂等，仍没有 ack/撤销/跨进程幂等/A2A。
- `inform` 不唤醒主会话；要唤醒必须选 continue/delegate/ask。
- 同一 handoff 只能 continue 一次；2.5.2 在排队阶段也挡住重复，TTL 10 分钟，重启后该记录丢失。
- 排队 append 失败重试 3×60ms；仍失败会写 `stage:'append', ok:false`，不保证绝对送达。
- 确认是 UX 边界，不是密码学证明。

**兼容**

- 依赖 DSH 的 `data-chat-turn` 做历史折叠；DOM 变化会影响。
- `Side: ` 前缀是 Better Sidebar 的兼容约定；对方规则变化可能失效。
- 只读白名单是显式集合；升级 DSH 后新读工具默认被拒。
- 保存的会话打开失败时，会话通常已创建，去列表里找。
- 行内引用依赖浏览器的 contenteditable / Selection / Range；输入法、粘贴或扩展制造的异常选区可能影响 chip 边界，2.5.1 已做守卫。
- 右栏 tab 标题依赖宿主 `sidebar.right.pane.tab.title` 与 `@deepseek-ai/dsh-client-ui-subagent`；宿主改 id/槽位时会回退 tab 原始标题，不影响打开/发送。

### 4.6 数据、隐私与清理

| 数据 | 位置 | 保留时间 | 清理 |
| --- | --- | --- | --- |
| 子会话日志 | DSH session store | 持久 | 随会话存储管理 |
| 保存的会话 | DSH session store | 持久 | 像普通会话删除 |
| handoff 消息 | 主会话日志 | 持久 | 删除主会话 |
| children 映射 | localStorage | 持久 | `localStorage.removeItem('dsh.side-discussion.v1.children')` |
| 草稿（含引用 segments） | localStorage | 持久 | `localStorage.removeItem('dsh.side-discussion.v1.drafts')` |
| 附件 | 内存 | 页面生命周期 | 关闭页面 |
| 回传排队/在途 continue | Host 内存 | 回合结束/落日志/10 分钟 TTL | 重启/卸载；无手动清理入口 |
| 可编辑状态 | Host 内存 | 进程生命周期 | 重启 |
| guard 日志 | `%TEMP%\dsh-side-discussion-guard.log` | 系统临时目录 | 系统清理/手动删除 |
| handoff 日志 | `%TEMP%\dsh-side-discussion-handoff.log` | 系统临时目录 | 系统清理/手动删除 |

**手动清理草稿/映射**（浏览器开发者工具 Console）：

```js
localStorage.removeItem('dsh.side-discussion.v1.drafts');
localStorage.removeItem('dsh.side-discussion.v1.children');
```

注意：

- 清理 `children` 会让已有侧边对话失去“保存”按钮和历史边界；先关闭旧 tab。
- 清理草稿不可恢复；引用随草稿一起清除；重要内容先发送或保存。
- 卸载插件不会自动删除已保存的会话、子会话日志、localStorage；需要手动清理。
- 插件没有云端同步；所有数据都在本机。

### 4.7 升级、降级与卸载

**升级**：

1. 在插件市场/npm 安装新版本。
2. 完全重启 DSH（或按宿主提示刷新）。
3. 打开旧侧边对话确认可继续/可保存；重点回归只读、保存、回传、历史。
4. 从 2.4.x 升到 2.5.0+ 时，旧纯文本草稿会自动迁移；2.4.1 的顶部引用卡片不再出现，升级前先把重要引用发送或保存。
5. 2.5.1 修复右栏 tab 标题不跟首问、空线程保存生成空会话、chip 串色；2.5.2 修复主会话运行中 inform 静默丢失、同一 handoff 重复 continue。升级后建议重开旧侧边 tab，确认标题变为 `Side: …`（旧 tab 的静态标题不会自己刷新）。
6. 2.5.2 的排队/在途状态只在内存；重启会丢，但落库后的 handoff 不受影响。

**降级**：

- 不建议降级：descriptor 版本、路由、保存格式可能不兼容。
- 降级前先把重要线程保存为顶层会话；保存的会话不依赖侧边对话插件。
- 降级后旧线程可能无法继续；保留原会话日志。
- 从 2.5.2 降到 2.5.1：运行中 inform 会重新出现排队丢失风险，重复 continue 也可能重复唤醒；降级前先避免依赖这两项。

**卸载**：

1. 禁用/移除插件。
2. 入口、路由、槽位消失；已保存的会话仍可用。
3. 子会话日志与 localStorage 不会自动删除；按 4.6 手动清理。
4. 卸载前建议保存所有重要侧边线程。

### 4.8 快捷键与常用操作

| 操作 | 快捷键/位置 |
| --- | --- |
| 发送 | Enter |
| 换行 | Shift+Enter |
| 关闭回传对话框 | Esc（发送中不关闭） |
| 停止 | 点“停止” |
| 打开侧边对话 | 动作行（空闲）/ 输入框上方（运行中）/ 侧边栏 `+` |
| 展开历史 | 点“历史” |
| 切换只读 | 点徽标 + 确认 |
| 插入引用 | 选中文本 → **Quote text** |
| 移除引用 | chip 上 `×`；或 chip 边界按 Backspace |
| 移除附件 | 缩略图 `×` |
| 拖放附件 | 拖到面板任意位置 |
| 保存 | 点“保存” |
| 回传 | 侧边对话动作行“回传到主会话” |

---
## 5. 附录

### 5.1 版本—需求—章节速查

| 版本 | 日期 | 需求增量 | 详见 |
| --- | --- | --- | --- |
| 1.x | ≤ 2026-11-26 | 托管 subagent 原型：继承历史、隐藏、回传；暴露 settlement、回收、任务页误弹 | 2.1.2、2.1.3 |
| 2.0.0 | 2026-11-27 | Plan B 自持运行时；只读；保存；`Side: ` 兼容 | 2.1.3、3.5 |
| 2.0.1 | 2026-11-27 | read 可见性修复；`/permissions` 同步 | 2.1.1 |
| 2.0.2 | 2026-11-27 | 冷恢复 `agents.resume` | 3.3.2、4.4 |
| 2.1.0 | 2026-11-27 | 点击即建空线程；正式 composer；首问命名 | 4.2.2、4.2.3 |
| 2.2.0 | 2026-11-27 | 图片/文件附件 | 4.2.7 |
| 2.2.1 / 2.2.2 | 2026-11-27 | handoff 卡片可渲染；正文默认隐藏 | 4.2.11 |
| 2.3.0 | 2026-11-27 | 思考强度 | 4.2.6 |
| 2.3.1 / 2.3.2 | 2026-11-27 | 卡片归属校验；继承历史隐藏异会话卡片 | 3.4.6、4.2.11 |
| 2.3.3 | 2026-12-01 | 保存回退持久日志（公开发布沿用 2.3.2） | 2.1.1、4.2.10 |
| 2.3.4 | 2026-12-02 | dsh-ui 输出白名单；面板拖放；主题 token | 4.2.7、4.5 |
| 2.3.5 | 2026-12-06 | 按线程草稿 | 4.2.9 |
| 2.4.0 / 2.4.1 | 2026-12-06 | 框选引用，输入区顶部 chip（2.5.0 起废弃） | 4.2.8 |
| 2.5.0 | 2026-12-06 | 行内 contenteditable 引用；草稿 segments；运行中入口回退 dock | 4.2.8、4.2.9、4.2.2 |
| 2.5.1 | 2026-12-06 | 右栏 tab 标题跟随首问；空线程保存只算自有消息；chip 原子化/选区守卫 | 4.2.2、4.2.8、4.2.10 |
| 2.5.2 | 2026-12-07 | 运行中 inform 排队 append 逃出宿主发布窗口；同一 handoff 在途 continue 去重 | 3.3.2、3.4.6、4.2.11 |

### 5.2 术语表

| 术语 | 含义 |
| --- | --- |
| 主会话 / Parent | 用户正常工作的 DSH 会话；侧边对话从它派生，回传也回到它 |
| 侧边对话 / Side chat | 本文产品：一个从主会话历史起步、默认隐藏、默认只读的辅助会话 |
| 隐藏子会话 | 带 `parentSession` + `origin:'subagent'` 元数据的子会话；不出现在普通会话列表 |
| 继承历史 / Seed | 创建时从父会话 `snapshotEvents()` 复制的事件序列；含工具调用、图片、进行中回合 |
| 延续边界 / `firstOwnTurn` | 第一个属于侧边对话自己的回合号；由 `session/end-seed` 边界前最后一个 `turn/start` 推出 |
| descriptor | 子会话里的 `subagent/descriptor`，声明 `provider:'side-discussion'`、`mode:'continuable'`、版本 3 |
| 只读白名单 | 允许在只读态执行的工具集合；写文件、跑命令、发消息等默认拒绝 |
| 临时可编辑 | 用户确认后对**当前子会话**解除只读；不持久化，重启恢复只读 |
| 保存的会话 | 用 `save` 把侧边对话复制成的普通顶层会话；可编辑、可出现在会话列表 |
| handoff | 用户确认后把侧边对话内容以结构化消息送回主会话的机制 |
| inform | handoff 意图之一：只送达、不唤醒主会话；可点卡片“让主会话继续处理” |
| continue / delegate / ask | handoff 意图：让主会话继续、委托处理、带着问题处理；都会唤醒主会话 |
| 冷恢复 | 子 Agent 已不在内存时，用 `agents.resume` 从持久日志恢复 |
| 发布窗口 | 宿主 `Session.commit()` 正在派发事件、`entry.appending=true` 的时段；此时重入 `append` 会被拒绝 |
| 在途 continue | 2.5.2 在 Host 内存记录的“某 handoff 已发起 continue、但还没落日志”状态；10 分钟 TTL |
| `stage:'append'` | handoff 日志里的排队投递阶段；`ok:true` 已写入，`ok:false` 重试耗尽 |
| tab 标题 | 右栏 `subagentchat` tab 的显示标题；2.5.1+ 订阅子会话实时 `title` |
| 草稿 | 按 child 存在 localStorage 的 `{v:2,segments}`；含文字和引用；刷新可恢复，发送成功才清 |
| 引用 / Quote | 用户框选文本后插入 contenteditable 的行内 chip；发送时变成 `> ` 引用块；随草稿持久化 |
| segments | 草稿的 `text`/`quote` 片段数组；引用与正文可交错，序列化时按宿主规则还原 |
| 附件暂存 | 附件只存在客户端内存；切 tab 保留，刷新/重启丢失 |

### 5.3 错误码与处置

所有 Host 错误统一为 `{ ok:false, error:{ code, message } }`。常见错误：

| code | HTTP | 含义 | 用户处置 |
| --- | --- | --- | --- |
| `bad-request` | 400 | 必填字段缺失或类型不对 | 关掉重开线程；持续出现则升级插件 |
| `bad-json` | 400 | 请求体不是合法 JSON | 插件内部错误；刷新/升级 |
| `empty-prompt` | 400 | 既没有文字也没有可读附件 | 输入文字或重新添加附件 |
| `attachment-rejected` | 400 | 图片缺 media type / 附件无法读取 | 换一个文件；确认文件仍存在 |
| `model-unavailable` | 400 | 模型或强度不可用 | 换模型/强度，或让主会话重新选择 |
| `confirmation-required` | 400 | 编辑或回传没有显式确认 | 勾选确认框后再提交 |
| `bad-intent` | 400 | 回传意图不在四种之内 | 选“仅告知/继续处理/委托/提问”之一 |
| `forbidden` | 403 | 请求未通过宿主来源校验 | 刷新 DSH 后重试 |
| `not-found` | 404 | 线程/子会话不存在 | 重新打开或新建侧边对话 |
| `handoff-not-found` | 404 | 主会话里已找不到该 handoff | 重新从侧边对话发起回传 |
| `method-error` | 405 | 非 POST 请求 | 插件内部错误；刷新/升级 |
| `parent-unavailable` | 409 | 主会话未打开/无法解析 | 先打开主会话，再操作侧边对话 |
| `child-unavailable` | 409 | 子会话不存在或日志不可读，无法恢复 | 先尝试保存；仍失败则重开线程 |
| `child-empty` | 409 | 线程没有自己的消息（继承历史不算），不能保存 | 先问一句，再点保存 |
| `already-active` | 409 | 该 handoff 已继续、已在途（2.5.2），或已带 `handoffRef`；也用于非 inform 的继续 | 不要重复点；卡片会直接置完成；到主会话查看 |
| `stop-failed` | 409 | 当前没有可停止的回合 | 等待结束或刷新 |
| `start-failed` | 409 | 旧托管入口启动失败 | 用正常入口新建线程 |
| `too-large` | 413 | 请求体超过 16 MiB | 减少附件数量/大小后重试 |
| `create-failed` | 500 | 创建子会话/写 descriptor/首问失败 | 重试；查看宿主日志；升级插件 |
| `save-failed` | 500 | 创建顶层会话失败 | 重试；重启 DSH 后再保存 |
| `internal` | 500 | 未分类内部错误 | 查看宿主日志并反馈 |
| `agents-unavailable` | 503 | 宿主 `agents` 服务不可用 | 重启 DSH |
| `attachments-unavailable` | 503 | 宿主附件服务不可用 | 去掉附件重试，或重启 DSH |

**日志位置**：

- `%TEMP%\dsh-side-discussion-handoff.log`：回传元数据（不含正文）；排队投递另有 `stage:'append', ok:true/false`。
- `%TEMP%\dsh-side-discussion-guard.log`：只读拒绝记录。
- DSH 自身的宿主日志：创建/保存/恢复失败的堆栈。

反馈问题时附上：版本、DSH 版本、复现步骤、错误码、相关日志片段（先脱敏）。

### 5.4 代码与文档索引

> 行号以当前 **2.5.2** 快照为准；升级后可能漂移。查找时优先搜函数名。

| 文件/位置 | 内容 |
| --- | --- |
| `index.js:39` | `openTurnClosers`：把进行中回合冻结为 `interrupted` |
| `index.js:134` | `buildSeed`：父事件 → 可继承种子 |
| `index.js:144` | `hasConversation`：只算 `session/end-seed` 后的自有消息 |
| `index.js:233-234` | 排队 append 重试：3 次 / 60ms |
| `index.js:241` | 在途 continue TTL：10 分钟 |
| `index.js:248` | `READ_ONLY_TOOLS`：只读白名单 |
| `index.js:539` | `createThread`：创建隐藏子会话、descriptor、首问 |
| `index.js:631` | `ensureChildAgent`：活取/冷恢复 |
| `index.js:694` | `promptThread`：续聊与附件 |
| `index.js:756` | `modelsThread`：模型目录 |
| `index.js:780` | `selectThreadModel`：切换模型/强度 |
| `index.js:800` | `permissionsThread`：查询只读态 |
| `index.js:806` | `setThreadEditable`：临时可编辑 |
| `index.js:829` | `stopThread`：停止回合 |
| `index.js:841` | `firstOwnTurnOf`：延续边界 |
| `index.js:862` | `captureChild`：内存镜像子会话日志 |
| `index.js:975` | `save`：保存为顶层会话（含 `hasConversation` 校验） |
| `index.js:1074` | `queueHandoff`：运行中排队 append（setImmediate/重试/审计） |
| `index.js:1158` | `handoffFields`：回传参数校验 |
| `index.js:1174` | `handoff`：送达/排队/唤醒 |
| `index.js:1197` | `handoffContinue`：inform 卡片继续 + 在途去重 |
| `index.js:1267` | `methods` 路由分发表 |
| `index.js:1281` | `/side-discussion/api` 注册 |
| `index.js:1303` | 请求体 16 MiB 上限 |
| `client.js:346` | `createHostChatTitle`：右栏 tab 实时标题 |
| `client.js:368-379` | 草稿/引用/附件限额（8 / 8000 / 64000 / 50 / 256K / 1M） |
| `client.js:507` | `readDraftSegments`：`{v:2,segments}` 读取与旧纯文本迁移 |
| `client.js:581` | `serializeComposerSegments`：发送序列化 |
| `client.js:601` | `createQuoteChip`：行内引用 chip |
| `client.js:639` | `quoteChipOf`：chip 原子性/选区判断 |
| `client.js:644` | `collectComposerSegments`：从编辑器收集 segments |
| `client.js:665` | `renderComposerSegments`：恢复 segments 到编辑器 |
| `client.js:681` | `suppressAutoTaskTabs`：关闭误判任务 tab |
| `client.js:1162` | `createEntry`：动作行/运行中 dock 入口 |
| `client.js:1389` | `createSideChatComposer`：contenteditable composer |
| `client.js:1681` | `insertChipAtCaret`：引用插入与上限 |
| `client.js:1726` | `insertQuote`：接管宿主 Quote text |
| `client.js:1745-1782` | 附件暂存与 8 个上限 |
| `client.js:2479-2552` | 槽位注册（入口、composer、徽标、历史、保存、回传、卡片、对话框、tab 标题、侧边栏） |
| `README.md` | 安装、使用、限制 |
| `DESIGN.md` | 架构与实现细节（部分章节保留旧托管流程，以本文 3.3 为准） |
| `PLAN.md` | 设计推演与分阶段计划 |
| `CHANGELOG.md` | 版本时间线与修复记录（本文时间线的主要来源） |
| `tests/TEST-CASES.md` | A–L 验收用例 |
| `tests/RESULTS-*.md` | 2.3.3–2.5.2 实测记录 |

### 5.5 测试覆盖矩阵

| 组 | 覆盖范围 | 关键验收 |
| --- | --- | --- |
| A 安装与加载 | link/npm、禁用启用、卸载、中英文 | 入口、路由、槽位正常；无残留 |
| B 入口与创建 | 空白会话、动作行、侧边栏 guide、多线程 | 点击即建空线程；首问命名；线程互不串 |
| C 继承历史 | 工具、图片、进行中回合、折叠、长历史 | 完整继承；进行中回合 `interrupted`；边界正确 |
| D 只读与对话 | 徽标、拒绝写、读工具、切编辑、重启、停止 | 默认只读；确认后可编辑；重启恢复只读 |
| E 模型与附件 | 模型、强度、图片、文件、无 catalog | 选择生效；附件只读路径；catalog 不可读可降级 |
| F 保存 | 正常、刷新后、重启后、空线程/纯继承历史、保存后对话 | 生成顶层会话；标题 `Side chat`；空线程 409；原线程仍可聊 |
| G 回传 | 四种意图、确认、卡片、排队、重复继续 | inform 不唤醒；未确认 400；G2 回合结束卡片出现；G7 重复/在途 409；异会话卡片隐藏 |
| H 刷新与重启 | F5、DSH 重启、模型/强度、切主会话 | 草稿恢复；子会话可继续/可保存；不串会话 |
| I 共存 | Better Sidebar 开/关、内置 subagent | 不误弹任务页；不占 sidechat/files/guide |
| J 升级与回退 | 旧线程、descriptor 缺失、降级 | J1–J3（2.3.2↔2.5.2）PASS；可保存优先；不可恢复时有明确错误 |
| K 发布门禁 | smoke-client、smoke-save、smoke-routes、smoke-handoff-queue、release-check、npm pack | 15 文件白名单；smoke 80/37/42/62/31；dry-run 通过；tag/市场条目正确 |
| L UI 专项 | dsh-ui 白名单、面板拖放、暗色发送键、tab 标题、行内引用、chip 原子性、segments 草稿、运行中入口 | 工具卡正常；拖放任意位置；主题正确；tab 标题跟首问；引用 8 条/8000 字/总量 64000；chip 边界可靠；L7/L8 通过 |

### 5.6 文档维护

- **改版本**：更新 2.1 时间线、5.1 速查、`CHANGELOG.md`；若是行为变化，补 2.3/2.4/2.5 的需求表。
- **改路由/参数**：更新 3.3.2 路由表、5.3 错误码；确认 4.2 的操作步骤仍成立。
- **改限额**：更新 4.5、4.2.7（附件）、4.2.8（引用，含总量 64000）、4.2.9（草稿 segments）、5.4 常量行号。
- **改 UI 文案/入口**：更新 4.1.2 界面地图、4.1.3 快速开始、4.2 对应小节、4.8 速查；入口显隐同时检查 3.3.1 与 4.2.2 的“运行中 dock”。
- **改继承/只读/handoff 逻辑**：同步更新 3.2 技术架构图、3.4 数据架构图、3.5 决策、3.6 安全与 3.4.6 时序。
- **改 handoff 排队/continue 幂等**：同步 3.3.2 的 `queueHandoff`/`pendingContinues`、3.4 的 T7/T8 与运行态实体、3.5 对应决策、3.6 重试/审计残余风险、4.2.11、4.5、5.3 的 `already-active`、5.4 行号与 5.5 的 G2/G7；`stage:'append'` 日志字段不能删。
- **改右栏 tab 标题**：同步 3.3.1 的 `createHostChatTitle`/`sidebar.right.pane.tab.title`、4.2.2/4.2.3、5.4 的 client 行号；宿主 tab id 变化时应回退静态标题。
- **改保存校验**：同步 3.3.2 的 `hasConversation`、4.2.10 的 `child-empty` 语义、5.3 错误码；不要把“继承历史”算成自有消息。
- **改引用/草稿**：同步 2.3 FR-08/FR-09、3.4 数据实体与存储键、4.2.8/4.2.9、4.5/4.6、5.4 的 client 行号；旧版顶部 chip 与纯文本草稿的迁移说明不能删。
- **图的可读性**：三张 Mermaid 图在支持 Mermaid 的 Markdown 查看器中可直接渲染；修改后至少检查节点名、箭头、子图闭合。
- **文档分工**：`README.md` 负责“快速上手”，`DESIGN.md` 负责“实现细节”，本文负责“产品需求 + 架构 + 使用”的整合叙述；三者冲突时以当前代码与 `CHANGELOG.md` 为准。
- **维护记录**：v2.5.2 / 2026-12-07 / 基于仓库当前快照；1.x 无精确日期，已在 2.1.1 注明；2.5.1 补 B5/F4/chip，2.5.2 补 G2/G7。

---

*本文是产品与工程共用的说明文档。若你只关心怎么用，直接从第 4 章开始；若你要改代码，先读 3.3–3.6；若你要判断“为什么做这些需求”，先读第 2 章的时间线。*

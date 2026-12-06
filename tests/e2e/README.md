# 隔离 GUI E2E（Playwright）

在**独立 DSH_HOME / 独立端口**上跑真实 GUI，不碰日常 profile 的会话与设置。插件仍通过 `link:` 指向本仓库，所以源码改动立即生效。

## 一次性准备

```powershell
$repo = "C:\Users\J3S5I3J\Documents\deepseek-harness\PLG-SideChat"
$dsh  = "C:\Users\J3S5I3J\AppData\Local\Programs\DeepSeek Harness"
$home = "$repo\.e2e\home"

# 1. 隔离 profile（只做一次）
$env:ELECTRON_RUN_AS_NODE = "1"
& "$dsh\DeepSeek Harness.exe" "$dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js" `
  --profile e2e --from-default-profile web --dump-config

# 2. 把插件装进隔离 profile（link 到本仓库）
& "$dsh\DeepSeek Harness.exe" "$dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js" `
  plugin --profile e2e add "link:$repo"

# 3. 凭证共享（同卷 HardLink；符号链接需要管理员）
New-Item -ItemType HardLink -Path "$home\.credentials.yaml" `
  -Target "C:\Users\J3S5I3J\.dsh\.credentials.yaml"
```

## 启动隔离实例

```powershell
$env:DSH_HOME = "<repo>\.e2e\home"
$env:ELECTRON_RUN_AS_NODE = "1"
Start-Process "$dsh\DeepSeek Harness.exe" `
  -ArgumentList "`"$dsh\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js`" --profile e2e --no-open --port 9604 --host 127.0.0.1" `
  -RedirectStandardOutput "<repo>\.e2e\out.log" -RedirectStandardError "<repo>\.e2e\err.log"

# 从 out.log 里取带 token 的地址
Get-Content "<repo>\.e2e\out.log" -Wait | Select-String "http://127.0.0.1:9604"
```

> `DeepSeek Harness.exe` 是 GUI 子系统程序：直接调用会立即返回且拿不到 stdout，必须用 `Start-Process -RedirectStandardOutput`。

## 跑用例

```powershell
node tests\e2e\sidechat.e2e.cjs `
  --url "http://127.0.0.1:9604/?token=<token>" `
  --out ".e2e\artifacts"
```

覆盖：

| 检查 | 对应手工用例 |
| --- | --- |
| E1 新建会话 + 主会话回合 | A1 |
| E2 入口打开侧边对话面板（只读/历史/保存/模型/发送） | A2、F1 |
| E2 tab 标题不是 `session-<uuid>` | B5（观察项） |
| E3 侧边对话首问与回复 | F2 |
| E4 保存为顶层会话 | D1 |
| E5 保存后刷新仍在 | H2/D5 |
| E6 空线程保存被 409 拦截 | F4 回归（D-2.5.1-4） |

## 注意

- 每次运行都会新建会话并写入隔离 `$DSH_HOME`，不影响日常 profile。
- 端口被占用时换 `--port 9605`；token 每个进程不同，不要复用旧 token。
- 插件卸载/重装后需要重启隔离实例，并重取 token。
- 该套件只覆盖主链路，不替代 P0 手动用例与主观视觉签收。

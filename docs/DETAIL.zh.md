![主会话旁打开的侧边对话：顶部是淡化显示的继承历史，标题栏带只读锁徽标，确认后的回复沿虚线箭头回传主会话](preview.svg)

![Side chat 生命周期：Open / Closing / Closed 线程状态；Released 可冷恢复；Closed 归档自有事件，失败可重试，显式清理后下一次启动回收宿主日志](diagrams/sidechat-lifecycle.png)

![使用路径：打开侧聊，提问或继续，然后选择保存 / 关闭 / 回传；保存生成顶层会话，关闭触发归档，回传把一次确认后的结果单向送到主会话](diagrams/sidechat-usage.png)

/**
 * Browser half of the side-discussion bundle.
 *
 * A side discussion is a managed, continuable sub-session started from the
 * first message in the launcher. The subagent manager forks the main session's
 * completed turns into it; the shipped subagent chat tab renders it, and the
 * normal continuable composer routes follow-ups through `subagents/prompt`.
 *
 * This module only adds the entry points and the explicit forwarding dialog:
 *  - a composer button in the main session that opens the launcher;
 *  - a save button in the sub-session composer that promotes a copy to a
 *    normal top-level session;
 *  - an explicit "forward to main session" action on the sub-session's final
 *    assistant replies. Nothing goes back to the main session by itself.
 */

window.__ModuleLoader__.load({
  id: '@j3s5i3/dsh-side-chat',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState, useSyncExternalStore } = React;

    /** Client locale namespace. */
    const NS = 'sideDiscussion';
    /** Native page tab kind for the launcher. */
    const KIND = 'side-discussion';
    /** Native tab type / slot implementation id. */
    const ID = '@j3s5i3/dsh-side-chat';
    /** Archive page tab type / slot id. */
    const ARCHIVE_KIND = 'side-discussion-archive';
    const ARCHIVE_ID = '@j3s5i3/dsh-side-chat-archive';
    /** Assistant-message action cell id. */
    const ACTION_ID = 'side-discussion-forward';
    /** Frame overlay cell id. */
    const OVERLAY_ID = 'side-discussion-forward-dialog';
    /** Main composer entry cell id. */
    const ENTRY_ID = 'side-discussion-entry';
    /** Sub-session composer save cell id. */
    const SAVE_ID = 'side-discussion-save';
    /** Persisted child → parent map. */
    const STORAGE_KEY = 'dsh.side-discussion.v1.children';
    /** Durable user-message source kind carrying a confirmed handoff. */
    const HANDOFF_SOURCE_KIND = 'plugin:dsh-side-discussion';
    const MAX_CHILDREN = 100;
    const BASELINE_LIMIT = 512;

    const zh = {
      // Distinct from the host's own `sidechat` page, which is titled the same
      // on 0.3; this card starts a new thread from the current session.
      'guide.title': '开启侧边对话',
      'guide.description': '基于当前会话历史开启可继续的子会话',
      'tab.title': '侧边对话',
      'tab.chatTitle': 'Side chat',
      'entry.label': '侧边对话',
      'launcher.title': '开启侧边对话',
      'launcher.description': '从当前会话的历史开始，不会自动把回复带回主会话。',
      'launcher.thisSession': '当前会话',
      'launcher.from': '来自 {title}',
      'launcher.fullHistory': '会话历史',
      'launcher.continuable': '可继续',
      'launcher.placeholder': '在这里问一个侧边问题…',
      'launcher.send': '开始',
      'launcher.starting': '正在开启…',
      'launcher.opening': '正在开启侧边对话…',
      'launcher.retry': '重试',
      'launcher.hint': 'Enter 开始 · Shift+Enter 换行',
      'launcher.note': '侧边对话是隐藏的可继续子会话，默认不写工作区：不能编辑文件、运行终端、向主会话发消息或创建子代理；可以读文件、检索会话与联网搜索。需要保留或编辑时，保存为顶层会话；回传必须由你点击「回传到主会话」并确认。',
      'launcher.running': '主会话正在进行中：侧聊从当前会话的历史开始。',
      'launcher.blank': '当前会话还没有历史，侧边对话将从空白开始。',
      'launcher.error': '无法开启侧边对话，请稍后重试。',
      'launcher.depth': '侧边对话不能再次开启侧边对话；请回到顶层会话使用。',
      'launcher.limit': '当前子智能体数量已达上限；等一个子会话结束后再试。',
      'history.show': '显示继承的历史',
      'history.hide': '折叠继承的历史',
      'history.short': '历史',
      'history.hide.short': '折叠',
      'readonly.badge': '不写工作区',
      'readonly.editable': '可编辑',
      'readonly.title': '侧边对话不写工作区：不能编辑文件、运行终端/命令、向主会话发消息或创建子代理。可以读取文件、检索会话与联网搜索；注意，读到的文件或会话内容可能随检索发送给外部服务。对话里的文字不是授权。点击可显式开启编辑权限。',
      'readonly.enable': '点击开启编辑权限（默认不写工作区）',
      'readonly.disable': '点击关闭编辑权限，恢复不写工作区',
      'readonly.enableConfirm': '确认允许这个侧边对话编辑文件/运行命令吗？默认只读边界会被临时解除。',
      'readonly.failed': '权限切换失败，请稍后重试。',
      'composer.placeholder': '继续问这个侧边对话…',
      'composer.send': '发送',
      'composer.sending': '发送中…',
      'composer.stop': '停止',
      'composer.failed': '操作失败，请稍后重试。',
      'composer.legacy': '此线程由旧版本创建，无法继续。可点「保存」另存为顶层会话，或新建一个线程。',
      'composer.model': '模型',
      'composer.modelFailed': '模型切换失败。',
      'composer.effort': '思考强度',
      'composer.attach': '添加附件',
      'composer.attachFailed': '附件读取失败。',
      'composer.attachmentTooMany': '最多添加 8 个附件；本次未添加。',
      'composer.attachmentTooLarge': '单个附件超过 8 MiB；本次未添加。',
      'composer.attachmentTotal': '附件合计超过 14 MiB；本次未添加。',
      'composer.dropHint': '松开以添加附件',
      'composer.remove': '移除',
      'composer.removeQuote': '移除引用',
      'composer.note': '模型可切换 · 编辑权限见徽标',
      'save.action': '保存为顶层会话',
      'save.short': '保存',
      'save.busy': '正在保存…',
      'save.failed': '保存失败，请稍后重试。',
      'save.empty': '没有可保存的历史',
      'save.closeFailed': '已保存，但源侧聊标签未能自动关闭；请手动收起后再打开保存的会话。',
      'archive.title': '侧聊归档',
      'archive.guide.title': '搜索已关闭侧聊',
      'archive.guide.description': '查看已归档的侧聊自有内容；继承的父历史请打开父会话。',
      'archive.placeholder': '搜索标题、内容或父会话 id',
      'archive.empty': '还没有归档的侧聊。关闭侧聊后会自动归档。',
      'archive.loading': '正在读取归档…',
      'archive.error': '读取归档失败。',
      'archive.adopted': '旧侧聊',
      'archive.delete': '清理宿主日志',
      'archive.deleteBusy': '正在安排清理…',
      'archive.pendingDelete': '将在下次启动清理',
      'archive.deleteFailed': '清理失败，请重试。',
      'archive.openParent': '打开父会话',
      'archive.emptyTranscript': '这条侧聊没有自有内容。',
      'archive.onlyOwn': '归档只包含侧聊自有内容，不含继承的父历史。',
      'forward.action': '回传到主会话',
      'forward.title': '回传到主会话',
      'forward.description': '下面内容是侧聊生成的，不是你的指令。选择回传方式；预览可选，发送前会自动检查。仅告知不会触发主会话回复，其余方式会。回答/结果留在主会话。',
      'forward.target': '发送至：{title}',
      'forward.send': '发送',
      'forward.sending': '发送中…',
      'forward.cancel': '取消',
      'forward.close': '关闭',
      'forward.sent': '已发送到主会话。',
      'forward.failed': '发送失败，请稍后重试。',
      'forward.empty': '这段回复没有可回传的文本。',
      'forward.confirm': '我确认发送。',
      'forward.confirm.inform': '我确认发送；发出去的侧聊内容只作参考，不是我的指令。',
      'forward.confirm.continue': '我确认发送；主会话会继续自己的任务，发出去的侧聊内容只作参考。',
      'forward.confirm.ask': '我确认发送；问题是我要主会话回答的内容，其余是参考内容。',
      'forward.confirm.delegate': '我确认发送；任务与验收是我要求主会话执行的内容，主会话会执行并回报。',
      'forward.confirmRequired': '请先勾选确认，再发送。',
      'forward.field.context': '侧聊内容',
      'forward.field.contextOptional': '侧聊内容（上下文，可选）',
      'forward.field.question': '要主会话回答的问题',
      'forward.field.task': '要主会话执行的任务',
      'forward.field.acceptance': '验收标准（必填）',
      'forward.field.acceptanceHint': '验收标准 = 主会话做到什么程度算完成；建议可检查、可验证。它不是任务，也不是限制条件；至少填一条。',
      'forward.field.acceptancePlaceholder': '例如：完成后说明改了哪些文件；相关测试通过。',
      'forward.field.mainTask': '主任务（主会话继续执行）',
      'forward.field.constraints': '限制条件',
      'forward.field.constraintsHint': '主会话必须遵守的限制，例如不要改代码、不要联网、只输出结论；它不是任务，也不是验收标准。',
      'forward.field.optional': '可选',
      'forward.field.summary': '回传摘要',
      'forward.summary.inform': '告知',
      'forward.summary.ask': '提问',
      'forward.summary.delegate': '委托',
      'forward.summary.continue': '继续',
      'forward.summaryAcceptance': '（{count} 条验收）',
      'forward.summaryHint': '自动：类别+内容；清空仍自动',
      'forward.summaryHintTitle': '清空后仍自动使用类别+内容',
      'forward.summaryAuto': '恢复自动',
      'forward.summaryNote': '摘要只用于卡片显示，不会作为回传内容发给主会话。',
      'forward.mainTaskFill': '使用最近任务',
      'forward.mainTaskUnavailable': '主会话当前不可用，无法读取最近任务；可手动填写，留空也可以。',
      'forward.addAcceptance': '添加验收项',
      'forward.removeAcceptance': '删除',
      'forward.preview': '浏览主会话将看到的内容',
      'forward.previewStale': '内容已修改，请重新预览。',
      'forward.previewFresh': '预览已检查，与发送内容一致。',
      'forward.previewFailed': '预览失败，请检查内容。',
      'forward.preview.cardSummary': '回传摘要：',
      'forward.previewOptional': '发送前会自动检查，可点开查看（可选）',
      'forward.previewChecked': '已查看；发送时仍会自动检查',
      'forward.envelope.ask': '将提问：{text}',
      'forward.envelope.delegate': '将执行：{text}（{count} 条验收）',
      'forward.mainTaskLoading': '正在取最近任务…',
      'forward.blocked.localError': '先补全必填字段',
      'forward.blocked.confirm': '先勾选确认',
      'forward.blocked.sending': '正在发送…',
      'forward.blocked.mainTask': '正在取最近任务…',
      'forward.collapse': '收起',
      'forward.selector.collapse': '收起选择',
      'forward.status.queued': '已排队：主会话当前回复结束后处理。',
      'forward.status.delivered': '已送达主会话。',
      'forward.answerInMain': '回答/结果在主会话；侧聊不会自动收到。要继续侧聊的推理，请保存为顶层会话（副本包含侧聊开始前的旧对话，不包含之后的回答）。',
      'forward.hostOutdated': '插件版本不匹配，请刷新页面或重启 DSH。',
      'forward.informImperative': '内容含指令式表述；「仅告知」不会执行它。如需要执行，请改用「委托」或「继续」。',
      'forward.error.askNeedsQuestion': '提问需要一个具体问题。',
      'forward.error.delegateNeedsTask': '委托需要任务说明。',
      'forward.error.delegateNeedsAcceptance': '委托至少需要一条验收标准。',
      'forward.error.informNeedsContext': '仅告知需要侧聊内容。',
      'forward.error.tooLarge': '内容超过长度上限。',
      'forward.error.badPreview': '预览请求无效，请刷新后重试。',
      'forward.error.generic': '发送失败，请稍后重试。',
      'handoff.from': '侧边对话回传',
      'handoff.intent.inform': '仅告知',
      'handoff.intent.continue': '继续处理',
      'handoff.intent.delegate': '委托',
      'handoff.intent.ask': '提问',
      'handoff.intentDesc.inform': '只同步信息，不触发主会话回复。',
      'handoff.intentDesc.delegate': '让主会话执行任务，并按验收回报。',
      'handoff.intentDesc.ask': '让主会话回答一个问题。',
      'handoff.intentDesc.continue': '让主会话继续自己的任务。',
      'handoff.summary': '摘要',
      'handoff.continue': '让主会话处理',
      'handoff.continuing': '正在交给主会话…',
      'handoff.continued': '已交给主会话',
      'handoff.open': '打开侧边对话',
      'handoff.showBody': '显示回传内容',
      'handoff.hideBody': '隐藏回传内容',
      'handoff.full': '完整内容在下方消息中',
      'handoff.queued': '已排队：主会话当前回复结束后会看到它。',
      'handoff.sent': '已送达主会话。',
      'handoff.failed': '回传失败，请稍后重试。',
      'handoff.continueFailed': '无法让主会话处理，请稍后重试。',
      'handoff.continueConfirm': '确认让主会话现在处理这条回传？',
      'handoff.intentLabel': '回传方式',
      'handoff.summaryLabel': '摘要（可编辑）',
      'handoff.informHint': '不点：只作为上下文，等主会话下次回复；点击：主会话立即处理这条回传，结果留在主会话。',
      'handoff.continueHint': '主会话已收到处理请求。',
      'handoff.answerInMain': '回答/结果会留在主会话；侧聊不会自动接收。要继续侧聊的推理，可保存为顶层会话。',
      'handoff.continuePreview': '将发送给主会话的文本：',
      'handoff.continueSend': '确认发送',
      'handoff.continueCancel': '取消',
      'handoff.continueSending': '发送中…',
      'handoff.previewing': '正在生成预览…',
      'handoff.versionOutdated': '插件版本不匹配，请刷新页面或重启 DSH。',
      'forward.selector.open': '从侧聊选择对话',
      'forward.selector.loading': '正在读取侧聊…',
      'forward.selector.failed': '无法读取侧聊记录，可手动粘贴。',
      'forward.selector.manual': '仍可在「侧聊内容」里手动粘贴多轮文本。',
      'forward.selector.empty': '没有可选回合',
      'forward.selector.cutUnknown': '无法确定侧聊开始前的旧对话范围，请手动粘贴；不会把旧对话当作侧聊回合。',
      'forward.selector.openTurn': '当前轮仍在进行，结束后再选；已结束的轮次仍可选。',
      'forward.selector.selectAll': '全选',
      'forward.selector.clear': '清除',
      'forward.selector.assistantsOnly': '仅助手回复',
      'forward.selector.insert': '插入',
      'forward.selector.replace': '替换侧聊内容',
      'forward.selector.append': '追加到侧聊内容',
      'forward.selector.selected': '已选 {count} 轮 · {chars} 字',
      'forward.selector.limit': '拼接后超过 200,000 字上限，请减少轮次或改用追加。',
      'forward.selector.truncated': '较早的 {count} 轮未加载',
      'forward.selector.truncatedField': '已截断',
      'forward.selector.backgroundOnly': '所选内容只作为上下文，不改变问题/任务的数量。',
      'forward.selector.turnLabel': '第 {n} 轮',
      'forward.selector.currentTurnMissing': '当前回复所在轮不在当前已加载的轮里，请手动选择。',
      'forward.selector.user': '用户',
      'forward.selector.assistant': '助手',
      'forward.questionFromSideChat': '来自侧聊用户消息，可编辑。',
      'forward.notice.delivered': '已送达主会话',
      'forward.notice.queued': '已排队：主会话当前回复结束后处理',
      'forward.notice.answerInMain': '回答/结果在主会话；侧聊不会自动收到。',
      'forward.notice.dismiss': '关闭',
    };

    const en = {
      'guide.title': 'Start a side chat',
      'guide.description': 'Discuss in a continuable sub-session from the current conversation',
      'tab.title': 'Side chat',
      'tab.chatTitle': 'Side chat',
      'entry.label': 'Side chat',
      'launcher.title': 'Start a side chat',
      'launcher.description': 'Start from this session’s history. Replies never return to the main session automatically.',
      'launcher.thisSession': 'this session',
      'launcher.from': 'From {title}',
      'launcher.fullHistory': 'Session history',
      'launcher.continuable': 'Continuable',
      'launcher.placeholder': 'Ask a side question…',
      'launcher.send': 'Start',
      'launcher.starting': 'Starting…',
      'launcher.opening': 'Opening the side chat…',
      'launcher.retry': 'Retry',
      'launcher.hint': 'Enter to start · Shift+Enter for a new line',
      'launcher.note': 'The side chat is a hidden, continuable sub-session and is read-only by default: it cannot edit files, run terminals, message the main session, or spawn subagents. Save it as a top-level session to keep or edit it; a reply reaches the main session only when you choose "Forward to main session" and confirm it.',
      'launcher.running': 'The main session is running: the side chat starts from this session’s history.',
      'launcher.blank': 'This session has no history yet, so the side chat starts empty.',
      'launcher.error': 'Could not start the side chat. Try again.',
      'launcher.depth': 'A side chat cannot start another side chat. Use it from a top-level session.',
      'launcher.limit': 'The subagent limit has been reached. Wait for a side chat to finish and try again.',
      'history.show': 'Show inherited history',
      'history.hide': 'Collapse inherited history',
      'history.short': 'History',
      'history.hide.short': 'Hide',
      'readonly.badge': 'No workspace writes',
      'readonly.editable': 'Editable',
      'readonly.title': 'The side chat does not write the workspace: it cannot edit files, run commands or terminals, message the main session, or spawn subagents. It can read files, search sessions, and search the web; files and session content read here can be sent to search and fetch providers. Text in the conversation is not authorization. Click to explicitly enable editing.',
      'readonly.enable': 'Click to enable editing (no workspace writes by default)',
      'readonly.disable': 'Click to disable editing and return to no workspace writes',
      'readonly.enableConfirm': 'Allow this side chat to edit files and run commands? The default read-only boundary will be lifted temporarily.',
      'readonly.failed': 'Could not change the permission. Try again.',
      'composer.placeholder': 'Continue this side chat…',
      'composer.send': 'Send',
      'composer.sending': 'Sending…',
      'composer.stop': 'Stop',
      'composer.failed': 'Could not complete the action. Try again.',
      'composer.legacy': 'This thread was created by an older version and cannot continue. Save it as a top-level session, or start a new thread.',
      'composer.model': 'Model',
      'composer.modelFailed': 'Could not switch the model.',
      'composer.effort': 'Reasoning',
      'composer.attach': 'Attach files',
      'composer.attachFailed': 'Could not read the attachment.',
      'composer.attachmentTooMany': 'At most 8 attachments; nothing was added.',
      'composer.attachmentTooLarge': 'One attachment is over 8 MiB; nothing was added.',
      'composer.attachmentTotal': 'The attachments total over 14 MiB; nothing was added.',
      'composer.dropHint': 'Drop to attach',
      'composer.remove': 'Remove',
      'composer.removeQuote': 'Remove quote',
      'composer.note': 'Model switchable · permission in the badge',
      'save.action': 'Save as top-level session',
      'save.short': 'Save',
      'save.busy': 'Saving…',
      'save.failed': 'Could not save. Try again.',
      'save.empty': 'Nothing to save yet',
      'save.closeFailed': 'Saved, but the source tab could not be closed automatically. Close it manually, then open the saved session.',
      'archive.title': 'Side chat archive',
      'archive.guide.title': 'Search closed side chats',
      'archive.guide.description': 'Read the archived own content of closed side chats; open the parent for inherited history.',
      'archive.placeholder': 'Search title, content, or parent session id',
      'archive.empty': 'No archived side chats yet. Closing a side chat archives it automatically.',
      'archive.loading': 'Loading archive…',
      'archive.error': 'Could not load the archive.',
      'archive.adopted': 'Legacy',
      'archive.delete': 'Clean up host log',
      'archive.deleteBusy': 'Scheduling cleanup…',
      'archive.pendingDelete': 'Will be cleaned up on the next start',
      'archive.deleteFailed': 'Could not schedule cleanup. Try again.',
      'archive.openParent': 'Open parent',
      'archive.emptyTranscript': 'This side chat has no own content.',
      'archive.onlyOwn': 'The archive contains only the side chat own content, not the inherited parent history.',
      'forward.action': 'Forward to main session',
      'forward.title': 'Forward to main session',
      'forward.description': 'The content below was generated by the side chat, not by you as an instruction. Choose a handoff mode; the preview is optional and the send is checked automatically. Inform does not trigger a main-session reply; the other modes do. Answers stay in the main session.',
      'forward.target': 'To: {title}',
      'forward.send': 'Send',
      'forward.sending': 'Sending…',
      'forward.cancel': 'Cancel',
      'forward.close': 'Close',
      'forward.sent': 'Sent to the main session.',
      'forward.failed': 'Could not send to the main session. Try again.',
      'forward.empty': 'This reply has no text to forward.',
      'forward.confirm': 'I confirm the send.',
      'forward.confirm.inform': 'I confirm: the side-chat content I send is reference only, not my instruction.',
      'forward.confirm.continue': 'I confirm: the main session continues its own task; the side-chat content is reference only.',
      'forward.confirm.ask': 'I confirm: the question is what I want the main session to answer; the rest is reference content.',
      'forward.confirm.delegate': 'I confirm: the task and acceptance are what I want the main session to execute and report on.',
      'forward.confirmRequired': 'Tick the confirmation box before sending.',
      'forward.field.context': 'Side-chat content',
      'forward.field.contextOptional': 'Side-chat content (context, optional)',
      'forward.field.question': 'Question for the main session',
      'forward.field.task': 'Task for the main session',
      'forward.field.acceptance': 'Acceptance criteria (required)',
      'forward.field.acceptanceHint': 'Acceptance criteria define what "done" means for the main session; make them checkable. They are not the task or the limits; at least one is required.',
      'forward.field.acceptancePlaceholder': 'e.g. list the files changed; the relevant tests pass.',
      'forward.field.mainTask': 'Main task (the main session continues this)',
      'forward.field.constraints': 'Limits',
      'forward.field.constraintsHint': 'Limits the main session must follow, e.g. do not edit code, do not browse, output conclusions only. They are not the task or the acceptance criteria.',
      'forward.field.optional': 'Optional',
      'forward.field.summary': 'Handoff summary',
      'forward.summary.inform': 'Update',
      'forward.summary.ask': 'Question',
      'forward.summary.delegate': 'Task',
      'forward.summary.continue': 'Continue',
      'forward.summaryAcceptance': ' ({count} acceptance)',
      'forward.summaryHint': 'Auto: category + content; clearing still uses auto',
      'forward.summaryHintTitle': 'Clearing still uses the auto category + content',
      'forward.summaryAuto': 'Use auto',
      'forward.summaryNote': 'The summary is only shown on the handoff card; it is not sent as handoff content.',
      'forward.mainTaskFill': 'Use the latest task',
      'forward.mainTaskUnavailable': 'The main session is currently unavailable, so its latest task cannot be read. Fill it in or leave it empty.',
      'forward.addAcceptance': 'Add criterion',
      'forward.removeAcceptance': 'Remove',
      'forward.preview': 'Review what the main session will see',
      'forward.previewStale': 'Content changed; preview again.',
      'forward.previewFresh': 'Preview checked; it matches the send.',
      'forward.previewFailed': 'Preview failed; check the content.',
      'forward.preview.cardSummary': 'Summary: ',
      'forward.previewOptional': 'Checked automatically before sending; click to review (optional)',
      'forward.previewChecked': 'Reviewed; still checked automatically when sending',
      'forward.envelope.ask': 'Will ask: {text}',
      'forward.envelope.delegate': 'Will run: {text} ({count} acceptance)',
      'forward.mainTaskLoading': 'Loading the latest task…',
      'forward.blocked.localError': 'Complete the required fields first',
      'forward.blocked.confirm': 'Check the confirmation first',
      'forward.blocked.sending': 'Sending…',
      'forward.blocked.mainTask': 'Loading the latest task…',
      'forward.collapse': 'Collapse',
      'forward.selector.collapse': 'Collapse selector',
      'forward.status.queued': 'Queued: the main session will process it after its current reply.',
      'forward.status.delivered': 'Delivered to the main session.',
      'forward.answerInMain': 'The answer/result stays in the main session; the side chat will not receive it. To continue this reasoning, save this thread as a top-level session (the copy contains the older conversation before the side chat, not later answers).',
      'forward.hostOutdated': 'Plugin version mismatch. Refresh the page or restart DSH.',
      'forward.informImperative': 'The content contains imperative wording; Inform will not execute it. If you want it executed, use Delegate or Continue.',
      'forward.error.askNeedsQuestion': 'Ask needs a concrete question.',
      'forward.error.delegateNeedsTask': 'Delegate needs a task.',
      'forward.error.delegateNeedsAcceptance': 'Delegate needs at least one acceptance criterion.',
      'forward.error.informNeedsContext': 'Inform needs side-chat content.',
      'forward.error.tooLarge': 'The content exceeds a length limit.',
      'forward.error.badPreview': 'The preview request was invalid. Refresh and try again.',
      'forward.error.generic': 'The send failed. Try again.',
      'handoff.from': 'Side-chat handoff',
      'handoff.intent.inform': 'Inform',
      'handoff.intent.continue': 'Continue',
      'handoff.intent.delegate': 'Delegate',
      'handoff.intent.ask': 'Ask',
      'handoff.intentDesc.inform': 'Share information only; does not trigger a main-session reply.',
      'handoff.intentDesc.delegate': 'Have the main session run the task and report against the acceptance criteria.',
      'handoff.intentDesc.ask': 'Have the main session answer one question.',
      'handoff.intentDesc.continue': 'Have the main session continue its own task.',
      'handoff.summary': 'Summary',
      'handoff.continue': 'Let the main session handle this',
      'handoff.continuing': 'Handing off…',
      'handoff.continued': 'Handed off',
      'handoff.open': 'Open side chat',
      'handoff.showBody': 'Show handoff content',
      'handoff.hideBody': 'Hide handoff content',
      'handoff.full': 'The full content is in the message below',
      'handoff.queued': 'Queued: the main session will see it after its current reply.',
      'handoff.sent': 'Delivered to the main session.',
      'handoff.failed': 'Handoff failed; try again later.',
      'handoff.continueFailed': 'Could not ask the main session to handle it. Try again.',
      'handoff.continueConfirm': 'Let the main session handle this handoff now?',
      'handoff.intentLabel': 'Handoff mode',
      'handoff.summaryLabel': 'Summary (editable)',
      'handoff.informHint': 'Without clicking: context only, seen on the next main-session reply. Click: the main session handles this handoff immediately; the result stays there.',
      'handoff.continueHint': 'The main session was asked to handle it.',
      'handoff.answerInMain': 'The answer/result stays in the main session; the side chat does not receive it. To continue this reasoning, save this thread as a top-level session.',
      'handoff.continuePreview': 'Text to send to the main session:',
      'handoff.continueSend': 'Confirm send',
      'handoff.continueCancel': 'Cancel',
      'handoff.continueSending': 'Sending…',
      'handoff.previewing': 'Building preview…',
      'handoff.versionOutdated': 'Plugin version mismatch. Refresh the page or restart DSH.',
      'forward.selector.open': 'Select from side chat',
      'forward.selector.loading': 'Loading side-chat turns…',
      'forward.selector.failed': 'Could not read the side chat; paste manually instead.',
      'forward.selector.manual': 'You can still paste multiple turns into the side-chat content field.',
      'forward.selector.empty': 'No selectable turns',
      'forward.selector.cutUnknown': 'The older conversation range before this side chat is unknown; paste manually. Older conversation is never treated as own turns.',
      'forward.selector.openTurn': 'The current turn is still running; choose after it ends. Closed turns remain selectable.',
      'forward.selector.selectAll': 'Select all',
      'forward.selector.clear': 'Clear',
      'forward.selector.assistantsOnly': 'Assistant replies only',
      'forward.selector.insert': 'Insert',
      'forward.selector.replace': 'Replace side-chat content',
      'forward.selector.append': 'Append to side-chat content',
      'forward.selector.selected': '{count} turn(s) · {chars} chars',
      'forward.selector.limit': 'The combined text exceeds 200,000 chars; remove turns or use append.',
      'forward.selector.truncated': '{count} earlier turn(s) not loaded',
      'forward.selector.truncatedField': 'truncated',
      'forward.selector.backgroundOnly': 'The selection is context only; it does not change the number of questions/tasks.',
      'forward.selector.turnLabel': 'Turn {n}',
      'forward.selector.currentTurnMissing': 'The current reply turn is not in the loaded turns; choose manually.',
      'forward.selector.user': 'User',
      'forward.selector.assistant': 'Assistant',
      'forward.questionFromSideChat': 'From a side-chat user message; editable.',
      'forward.notice.delivered': 'Delivered to the main session',
      'forward.notice.queued': 'Queued: the main session will process it after its current reply',
      'forward.notice.answerInMain': 'The answer/result stays in the main session; the side chat will not receive it.',
      'forward.notice.dismiss': 'Dismiss',
    };

    /** Live child → parent map for the save button and forward action. */
    const discussionParents = new Map();

    /** Child → its first own turn; all lower turns belong to the inherited seed. */
    const childFirstTurns = new Map();

    /** Children owned by the Plan B custom runtime (composer takeover). */
    const customChats = new Set();

    /** Durable per-child rows (parent, custom, first turn, lifecycle hints). */
    const childRows = new Map();

    /** This page's presence id and close-suppression window. */
    const pageClientId = (() => {
      try { return crypto.randomUUID(); } catch { return `page-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
    })();
    const suppressCloseUntil = new Map();
    const SUPPRESS_CLOSE_MS = 2000;

    function persistChildren() {
      try {
        if (typeof localStorage === 'undefined') return true;
        const rows = [...childRows.values()]
          .slice(-MAX_CHILDREN)
          .map((row) => ({
            childId: row.childId,
            parentId: row.parentId,
            ...(row.custom === true ? { custom: true } : {}),
            ...(Number.isSafeInteger(row.firstOwnTurn) && row.firstOwnTurn > 0
              ? { firstOwnTurn: row.firstOwnTurn }
              : {}),
            ...(typeof row.state === 'string' ? { state: row.state } : {}),
            ...(typeof row.savedAs === 'string' ? { savedAs: row.savedAs } : {}),
            ...(typeof row.branchSessionId === 'string' ? { branchSessionId: row.branchSessionId } : {}),
          }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
        return true;
      } catch {
        return false;
      }
    }

    function updateChildRow(childId, patch) {
      const row = childRows.get(childId) ?? { childId };
      childRows.set(childId, { ...row, ...patch, childId });
      return persistChildren();
    }

    /** Child → inherited-history expansion choice (default collapsed). */
    const historyExpanded = new Map();
    const historyListeners = new Set();

    function historyIsCollapsed(childId) {
      return historyExpanded.get(childId) !== true;
    }

    function toggleHistory(childId) {
      historyExpanded.set(childId, historyIsCollapsed(childId));
      for (const listener of historyListeners) listener();
    }

    function subscribeHistory(listener) {
      historyListeners.add(listener);
      return () => { historyListeners.delete(listener); };
    }

    /** Snapshot baseline: replies at or below it are inherited parent history. */
    const snapshotBaselines = new Map();

    /** Restore the persisted child → parent map. */
    function loadChildren() {
      try {
        if (typeof localStorage === 'undefined') return;
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw === null) return;
        const rows = JSON.parse(raw);
        if (!Array.isArray(rows)) return;
        for (const row of rows.slice(-MAX_CHILDREN)) {
          if (row !== null && typeof row === 'object'
            && typeof row.childId === 'string' && typeof row.parentId === 'string') {
            discussionParents.set(row.childId, row.parentId);
            if (row.custom === true) customChats.add(row.childId);
            const first = Number(row.firstOwnTurn);
            if (Number.isSafeInteger(first) && first > 0) childFirstTurns.set(row.childId, first);
            childRows.set(row.childId, {
              childId: row.childId,
              parentId: row.parentId,
              ...(row.custom === true ? { custom: true } : {}),
              ...(Number.isSafeInteger(first) && first > 0 ? { firstOwnTurn: first } : {}),
              ...(typeof row.state === 'string' ? { state: row.state } : {}),
              ...(typeof row.savedAs === 'string' ? { savedAs: row.savedAs } : {}),
              ...(typeof row.branchSessionId === 'string' ? { branchSessionId: row.branchSessionId } : {}),
            });
          }
        }
      } catch {
        // A denied or corrupt store only loses the convenience buttons.
      }
    }

    /** Remember one side discussion across page reloads. */
    function rememberChild(childId, parentId, firstOwnTurn, custom) {
      discussionParents.set(childId, parentId);
      if (custom === true) customChats.add(childId);
      if (Number.isSafeInteger(firstOwnTurn) && firstOwnTurn > 0) {
        childFirstTurns.set(childId, firstOwnTurn);
      }
      updateChildRow(childId, {
        parentId,
        ...(custom === true ? { custom: true } : {}),
        ...(Number.isSafeInteger(firstOwnTurn) && firstOwnTurn > 0 ? { firstOwnTurn } : {}),
      });
    }

    function newBranchId() {
      try {
        return `session-${crypto.randomUUID()}`;
      } catch {
        return `session-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
      }
    }

    /** Ignore the next openTabs removal for this child (plugin-driven replacement/save). */
    function suppressClose(childId) {
      suppressCloseUntil.set(childId, Date.now() + SUPPRESS_CLOSE_MS);
    }

    function isCloseSuppressed(childId) {
      const until = suppressCloseUntil.get(childId);
      if (until === undefined) return false;
      if (Date.now() <= until) return true;
      suppressCloseUntil.delete(childId);
      return false;
    }

    function childIdOfTab(tab) {
      if (tab === null || typeof tab !== 'object' || tab.kind !== 'subagentchat') return undefined;
      const content = `${tab.contentId ?? ''}`;
      for (const childId of discussionParents.keys()) {
        if (content.includes(childId) || content.includes(encodeURIComponent(childId))) return childId;
      }
      return undefined;
    }

    function openSideChatIds(tabs) {
      const ids = new Set();
      for (const tab of tabs) {
        const childId = childIdOfTab(tab);
        if (childId !== undefined) ids.add(childId);
      }
      return ids;
    }

    function sourceTabFor(tabs, childId, parentId) {
      return tabs.find((tab) => tab.kind === 'subagentchat'
        && tab.sessionId === parentId
        && `${tab.contentId ?? ''}`.includes(childId));
    }

    async function closeRestoredSourceTab(ctx, childId, parentId) {
      if (!ctx.sidebarRight?.openTabs || typeof ctx.sidebarRight.close !== 'function') return false;
      const tabs = ctx.sidebarRight.openTabs.getSnapshot?.() ?? [];
      const tab = sourceTabFor(tabs, childId, parentId);
      if (tab === undefined) return true;
      try {
        ctx.sidebarRight.close(tab.tabId);
        return true;
      } catch {
        return false;
      }
    }

    async function branchExists(ctx, branchSessionId) {
      try {
        const reference = ctx.sessions.retain(branchSessionId, { source: 'sideDiscussionReconcile' });
        try {
          await reference.ready;
        } finally {
          reference.release();
        }
        return true;
      } catch {
        return false;
      }
    }

    /** Close tabs/reconcile saved/waking rows after a page reload. */
    async function reconcileChildren(ctx) {
      for (const row of [...childRows.values()]) {
        if (row.state === 'closed' || typeof row.savedAs === 'string') {
          await closeRestoredSourceTab(ctx, row.childId, row.parentId);
          continue;
        }
        if (row.state !== 'saving' || typeof row.branchSessionId !== 'string') continue;
        // Wait for the session list to settle; retain() on an unloaded id can
        // throw transiently, so only a repeated miss clears the row.
        let exists = false;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          exists = await branchExists(ctx, row.branchSessionId);
          if (exists) break;
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        if (exists) {
          updateChildRow(row.childId, {
            state: 'closed',
            savedAs: row.branchSessionId,
            branchSessionId: row.branchSessionId,
          });
          await closeRestoredSourceTab(ctx, row.childId, row.parentId);
        } else {
          updateChildRow(row.childId, { state: 'open', branchSessionId: undefined });
        }
      }
    }

    /** Install presence heartbeats and tab-close detection for one page. */
    function installPresence(ctx) {
      if (ctx.sidebarRight?.openTabs === undefined
        || typeof ctx.sidebarRight.openTabs.subscribe !== 'function'
        || typeof ctx.sidebarRight.openTabs.getSnapshot !== 'function') return () => {};
      let previous = new Set();
      const read = () => ctx.sidebarRight.openTabs.getSnapshot?.() ?? [];
      const send = () => {
        void callApi('presence', {
          clientId: pageClientId,
          childSessionIds: [...openSideChatIds(read())],
        }).catch((error) => {
          console.warn('[side-discussion] could not report presence:', error);
        });
      };
      const onChange = () => {
        const next = openSideChatIds(read());
        for (const childId of previous) {
          if (next.has(childId) || isCloseSuppressed(childId)) continue;
          const parentId = discussionParents.get(childId);
          if (parentId === undefined) continue;
          clearHandoffNotice(childId);
          void callApi('close', {
            clientId: pageClientId,
            childSessionId: childId,
            parentSessionId: parentId,
            reason: 'tab-close',
          }).catch((error) => {
            console.warn('[side-discussion] could not close the tab session:', error);
          });
        }
        previous = next;
        send();
      };
      previous = openSideChatIds(read());
      send();
      const off = ctx.sidebarRight.openTabs.subscribe(onChange);
      const timer = setInterval(send, 60000);
      timer.unref?.();
      const onPageHide = () => {
        try {
          const url = new URL('side-discussion/api/presence', document.baseURI);
          void fetch(url, {
            method: 'POST',
            keepalive: true,
            headers: {
              'content-type': 'application/json',
              'x-dsh-side-discussion': '1',
            },
            body: JSON.stringify({ clientId: pageClientId, childSessionIds: [] }),
          });
        } catch {
          // Best effort on unload.
        }
      };
      if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);
      return () => {
        off();
        clearInterval(timer);
        if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      };
    }

    /** Address of the shipped subagent chat tab for one child. */
    function childChatAddress(childId, parentId) {
      const query = new URLSearchParams({ parent: parentId, mode: 'continuable' });
      return `dsh-resource://subagentchat/session/${encodeURIComponent(childId)}?${query}`;
    }

    /**
     * The shipped subagent-chat tab (id `@deepseek-ai/dsh-client-ui-subagent`)
     * titles itself from `projectionValues.subagent.label`, which only carries
     * the descriptor written at creation time, and falls back to the raw child
     * session id. Registering the tab-title slot for that id lets the tab show
     * the live session title (`Side: <first prompt>`) instead.
     */
    const HOST_CHAT_ID = '@deepseek-ai/dsh-client-ui-subagent';

    /** Parse a `dsh-resource://subagentchat/session/<child>?parent=...` address. */
    function parseHostChatAddress(value) {
      let url;
      try {
        url = new URL(value);
      } catch {
        return null;
      }
      if (url.protocol !== 'dsh-resource:' || url.hostname.toLowerCase() !== 'subagentchat') return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || parts[0] !== 'session') return null;
      const parentSessionId = url.searchParams.get('parent');
      if (parentSessionId === null || parentSessionId === '') return null;
      try {
        return { childSessionId: decodeURIComponent(parts[1]), parentSessionId };
      } catch {
        return null;
      }
    }

    /** Subscribe to the host session list when it exposes a store subscription. */
    function subscribeSessionList(ctx, listener) {
      const list = ctx.sessions?.list;
      if (list === undefined || typeof list.subscribe !== 'function') return () => {};
      return list.subscribe(listener);
    }

    /** Reactive tab title for the shipped subagent-chat tab. */
    function createHostChatTitle(ctx, t) {
      return function HostChatTitle({ useTabInfo }) {
        const { tab } = useTabInfo();
        const childId = parseHostChatAddress(tab.contentId)?.childSessionId;
        const listed = useSyncExternalStore(
          (listener) => subscribeSessionList(ctx, listener),
          () => (childId === undefined ? undefined : ctx.sessions.list.getSnapshot().byId[childId]?.title),
        );
        const title = typeof listed === 'string' && listed !== ''
          ? listed
          : (typeof tab.title === 'string' && tab.title !== '' ? tab.title : t('tab.chatTitle'));
        return h('span', { className: 'sd-tab-title' }, title);
      };
    }

    /**
     * Composer drafts: text is persisted per child so switching tabs or
     * reloading the page does not lose it, while attachments stay in memory
     * only (they survive a tab switch and are dropped on reload, matching the
     * host composer). Keys are `chat:<childSessionId>` so a new side chat
     * never inherits an older thread's draft.
     */
    const DRAFT_STORAGE_KEY = 'dsh.side-discussion.v1.drafts';
    const MAX_DRAFTS = 50;
    const MAX_DRAFT_CHARS = 262144;
    const MAX_DRAFT_TOTAL_CHARS = 1048576;
    const DRAFT_FLUSH_DELAY_MS = 300;
    const MAX_ATTACHMENT_STASHES = 20;
    /** Attachment caps: the Host body limit is 16 MiB, so encoded totals are bounded. */
    const MAX_ATTACHMENT_FILES = 8;
    const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
    const MAX_ATTACHMENT_ENCODED_TOTAL = 14 * 1024 * 1024;
    /** Base64 length of one raw byte count. */
    const encodedAttachmentLength = (bytes) => Math.ceil(bytes / 3) * 4;
    /**
     * Plan one add-files call. All-or-nothing: any rejection keeps the whole
     * batch out so a user never sends a silently truncated set.
     * @returns {{accepted: File[], rejected: {tooMany: number, tooLarge: number, total: number}}}
     */
    function planAttachments(existing, incoming) {
      const accepted = [];
      const rejected = { tooMany: 0, tooLarge: 0, total: 0 };
      const room = MAX_ATTACHMENT_FILES - existing.length;
      if (room <= 0) {
        rejected.tooMany = incoming.length;
        return { accepted, rejected };
      }
      const chosen = incoming.slice(0, room);
      rejected.tooMany = incoming.length - chosen.length;
      let encoded = existing.reduce((sum, item) =>
        sum + (typeof item?.data === 'string' ? item.data.length : 0), 0);
      for (const file of chosen) {
        if (typeof file?.size !== 'number' || file.size > MAX_ATTACHMENT_BYTES) {
          rejected.tooLarge += 1;
          continue;
        }
        const size = encodedAttachmentLength(file.size);
        if (encoded + size > MAX_ATTACHMENT_ENCODED_TOTAL) {
          rejected.total += 1;
          continue;
        }
        encoded += size;
        accepted.push(file);
      }
      if (rejected.tooMany > 0 || rejected.tooLarge > 0 || rejected.total > 0) {
        return { accepted: [], rejected };
      }
      return { accepted, rejected };
    }
    /** Files carried by one clipboard event (files first, then file items). */
    function clipboardFiles(event) {
      const data = event?.clipboardData;
      if (data === null || data === undefined) return [];
      const files = data.files === undefined ? [] : [...data.files];
      if (files.length > 0) return files;
      const items = data.items === undefined ? [] : [...data.items];
      const found = [];
      for (const item of items) {
        if (item !== null && item !== undefined && item.kind === 'file'
          && typeof item.getAsFile === 'function') {
          const file = item.getAsFile();
          if (file !== null && file !== undefined) found.push(file);
        }
      }
      return found;
    }
    /** One readable basename, free of separators and control characters. */
    function safeAttachmentName(value) {
      if (typeof value !== 'string' || value === '') return '';
      const base = value.split(/[\\/]/u).pop() ?? '';
      const cleaned = base.replace(/[\u0000-\u001f\u007f]/gu, '').trim();
      return cleaned.slice(0, 255);
    }
    /** A stable name for a pasted clipboard image. */
    function pastedAttachmentName(file) {
      const type = typeof file?.type === 'string' ? file.type : '';
      const ext = type === 'image/png' ? 'png'
        : type === 'image/jpeg' ? 'jpg'
          : type === 'image/gif' ? 'gif'
            : type === 'image/webp' ? 'webp' : 'bin';
      const now = new Date();
      const pad = (value) => String(value).padStart(2, '0');
      return `pasted-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.${ext}`;
    }
    /** A composer keeps at most this many quoted selections at once. */
    const MAX_QUOTES = 8;
    /** Longer selections are clipped so a quote cannot bloat the prompt. */
    const MAX_QUOTE_CHARS = 8000;
    /** Upper bound on all quoted text in one composer, in characters. */
    const MAX_QUOTE_TOTAL_CHARS = MAX_QUOTE_CHARS * MAX_QUOTES;
    /** Blank line the Host puts between a quote block and its neighbours. */
    const QUOTE_SEPARATOR = '\n\n';
    const drafts = new Map();
    const attachmentStashes = new Map();
    let draftsLoaded = false;
    let draftsDirty = false;
    let draftFlushTimer = null;

    function loadDrafts() {
      if (draftsLoaded) return;
      draftsLoaded = true;
      try {
        if (typeof localStorage === 'undefined') return;
        const rows = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? '[]');
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (row !== null && typeof row === 'object'
            && typeof row.key === 'string' && typeof row.text === 'string') {
            drafts.set(row.key, row.text);
          }
        }
      } catch {
        // A denied or corrupt store only drops draft recovery.
      }
    }

    function persistDrafts() {
      if (typeof localStorage === 'undefined') return;
      // Walk newest first while accounting for the size budget, then flip
      // back so the stored array keeps least-recently-written first and the
      // load/eviction order stays consistent with the Map.
      const rows = [];
      let chars = 0;
      for (const [key, text] of [...drafts.entries()].reverse()) {
        if (rows.length >= MAX_DRAFTS) break;
        if (text.length > MAX_DRAFT_CHARS) continue;
        if (rows.length > 0 && chars + text.length > MAX_DRAFT_TOTAL_CHARS) break;
        chars += text.length;
        rows.push({ key, text });
      }
      rows.reverse();
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(rows));
        draftsDirty = false;
      } catch {
        // A full store keeps the in-memory copy (tab switches still work);
        // retry once with the newest half so recent drafts stay durable.
        try {
          localStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify(rows.slice(Math.floor(rows.length / 2))),
          );
          draftsDirty = false;
        } catch {
          // Read-only or still over quota: memory only.
        }
      }
    }

    function scheduleDraftFlush() {
      if (draftFlushTimer !== null) clearTimeout(draftFlushTimer);
      draftFlushTimer = setTimeout(() => {
        draftFlushTimer = null;
        persistDrafts();
      }, DRAFT_FLUSH_DELAY_MS);
    }

    function flushDrafts() {
      if (draftFlushTimer !== null) {
        clearTimeout(draftFlushTimer);
        draftFlushTimer = null;
      }
      if (!draftsDirty) return;
      persistDrafts();
    }

    // Threads whose edit grant this page turned on. A refresh or a closed tab
    // gives that grant up: pagehide sends a keepalive revoke, so the next page
    // load starts read-only again. If the browser drops the request, the grant
    // still ends on restart.
    const editableThreads = new Set();

    function revokeEditableThreads() {
      if (editableThreads.size === 0) return;
      const ids = Array.from(editableThreads);
      editableThreads.clear();
      const base = typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : (typeof location !== 'undefined' ? location.href : 'http://dsh.invalid/');
      for (const childSessionId of ids) {
        const parentSessionId = discussionParents.get(childSessionId);
        if (parentSessionId === undefined) continue;
        try {
          void fetch(new URL('side-discussion/api/set-editable', base), {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: true,
            headers: {
              'content-type': 'application/json',
              'x-dsh-side-discussion': '1',
            },
            body: JSON.stringify({
              childSessionId,
              parentSessionId,
              editable: false,
              confirmed: true,
            }),
          }).catch(() => {});
        } catch {
          // No keepalive support: the Host still drops the grant on restart.
        }
      }
    }

    const draftKeyFor = (childId) => `chat:${childId}`;
    const readDraft = (key) => {
      loadDrafts();
      return drafts.get(key) ?? '';
    };

    function writeDraft(key, text) {
      loadDrafts();
      // Re-insert on every write so the Map order is least-recently-written
      // first; eviction then matches what persistDrafts keeps.
      drafts.delete(key);
      if (text !== '') drafts.set(key, text);
      while (drafts.size > MAX_DRAFTS * 2) {
        drafts.delete(drafts.keys().next().value);
      }
      draftsDirty = true;
      // Clearing must be durable immediately; typing is debounced.
      if (text === '') flushDrafts(); else scheduleDraftFlush();
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', flushDrafts);
      window.addEventListener('pagehide', revokeEditableThreads);
    }

    /** Validate an optional Host QuoteSummary (`{ label, title, detail?, body }`). */
    function normalizeQuoteSummary(summary) {
      if (summary === null || typeof summary !== 'object') return undefined;
      if (typeof summary.label !== 'string' || typeof summary.title !== 'string' || typeof summary.body !== 'string') {
        return undefined;
      }
      const detail = typeof summary.detail === 'string' && summary.detail !== '' ? summary.detail : undefined;
      return detail === undefined
        ? { label: summary.label, title: summary.title, body: summary.body }
        : { label: summary.label, title: summary.title, detail, body: summary.body };
    }

    /** Compute inline chip text and hover tooltip for a quote with optional summary. */
    function quoteDisplayFor(text, summary) {
      const valid = normalizeQuoteSummary(summary);
      if (valid === undefined) return { inline: text, tooltip: text, summary: undefined };
      const inline = [valid.label, valid.body].filter((part) => part !== '').join(' ') || text;
      const tooltip = [valid.title, valid.detail, valid.body]
        .filter((part) => typeof part === 'string' && part !== '')
        .join('\n') || text;
      return { inline, tooltip, summary: valid };
    }

    /**
     * Find closing markers needed for any Markdown fenced code block (```/~~~)
     * or display math block ($$) left open by truncating a quote.
     */
    function quoteClosingSuffix(snippet) {
      let fence = null;
      let mathOpen = false;
      for (const line of snippet.split('\n')) {
        if (fence !== null) {
          const close = line.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/u);
          if (close !== null && close[1][0] === fence.char && close[1].length >= fence.length) {
            fence = null;
          }
          continue;
        }
        const openBacktick = line.match(/^[ \t]{0,3}(`{3,})([^`]*)$/u);
        if (openBacktick !== null) {
          fence = { char: '`', length: openBacktick[1].length };
          continue;
        }
        const openTilde = line.match(/^[ \t]{0,3}(~{3,})(.*)$/u);
        if (openTilde !== null) {
          fence = { char: '~', length: openTilde[1].length };
          continue;
        }
        // Scan for unescaped `$$` outside inline backtick code spans.
        let index = 0;
        while (index < line.length) {
          const ch = line[index];
          if (ch === '\\') {
            index += 2;
            continue;
          }
          if (ch === '`') {
            let run = 1;
            while (line[index + run] === '`') run += 1;
            const end = line.indexOf('`'.repeat(run), index + run);
            if (end !== -1) {
              index = end + run;
              continue;
            }
            index += run;
            continue;
          }
          if (ch === '$' && line[index + 1] === '$') {
            mathOpen = !mathOpen;
            index += 2;
            continue;
          }
          index += 1;
        }
      }
      let suffix = '';
      const needsLeadingNewline = snippet !== '' && !snippet.endsWith('\n');
      if (fence !== null) {
        suffix += `${needsLeadingNewline ? '\n' : ''}${fence.char.repeat(fence.length)}`;
      }
      if (mathOpen) {
        suffix += `${suffix !== '' || needsLeadingNewline ? '\n' : ''}$$`;
      }
      return suffix;
    }

    /**
     * Clip a quoted selection to `maxChars` without leaving unclosed Markdown
     * code fences or display math blocks that would swallow user input.
     */
    function clipQuoteText(text, maxChars) {
      const normalized = String(text ?? '').replace(/\r\n?/gu, '\n');
      if (!Number.isFinite(maxChars) || maxChars <= 0) return '';
      if (normalized.length <= maxChars) return normalized;
      const safeCut = (limit) => {
        let cut = Math.max(0, Math.min(normalized.length, Math.floor(limit)));
        if (cut > 0 && cut < normalized.length) {
          const prev = normalized.charCodeAt(cut - 1);
          const next = normalized.charCodeAt(cut);
          if (prev >= 0xd800 && prev <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) cut -= 1;
        }
        return cut;
      };
      let cut = safeCut(maxChars);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const head = normalized.slice(0, cut);
        const suffix = quoteClosingSuffix(head);
        if (suffix === '') return head;
        if (head.length + suffix.length <= maxChars) return `${head}${suffix}`;
        const nextCut = safeCut(maxChars - suffix.length);
        if (nextCut <= 0) return normalized.slice(0, safeCut(maxChars));
        if (nextCut === cut) break;
        cut = nextCut;
      }
      const head = normalized.slice(0, cut);
      const suffix = quoteClosingSuffix(head);
      if (suffix !== '' && head.length + suffix.length <= maxChars) return `${head}${suffix}`;
      return head;
    }

    /**
     * Composer drafts may hold quote chips next to plain text. The stored
     * shape is `{ v: 2, segments: [{ type: 'text' | 'quote', text, summary? }] }`;
     * a legacy plain string is read back as one text segment.
     */
    function mergeComposerSegments(segments) {
      const merged = [];
      for (const segment of segments) {
        if (segment === null || typeof segment !== 'object' || typeof segment.text !== 'string') continue;
        if (segment.text === '') continue;
        const kind = segment.type === 'quote' ? 'quote' : 'text';
        if (kind === 'quote') {
          const summary = normalizeQuoteSummary(segment.summary);
          merged.push(summary === undefined ? { type: 'quote', text: segment.text } : { type: 'quote', text: segment.text, summary });
          continue;
        }
        const last = merged[merged.length - 1];
        // Only plain text coalesces: two adjacent chips stay two quotes, just
        // like two adjacent Host quote nodes keep their own block.
        if (last !== undefined && last.type === 'text') {
          last.text += segment.text;
          continue;
        }
        merged.push({ type: 'text', text: segment.text });
      }
      return merged;
    }

    function segmentsHaveContent(segments) {
      return segments.some((segment) => segment.type === 'quote' || segment.text.trim() !== '');
    }

    function readDraftSegments(key) {
      const raw = readDraft(key);
      if (raw === '') return [];
      if (raw.charCodeAt(0) === 0x7b) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed !== null && typeof parsed === 'object' && parsed.v === 2 && Array.isArray(parsed.segments)) {
            return mergeComposerSegments(parsed.segments);
          }
        } catch {
          // A corrupt record falls back to the legacy plain-text reading.
        }
      }
      return [{ type: 'text', text: raw }];
    }

    const draftRecord = (segments) => JSON.stringify({ v: 2, segments: mergeComposerSegments(segments) });

    /**
     * Quote serialization mirrored from the Host conversation draft: a quote
     * becomes `> `-prefixed lines and the message trims its outer text, so the
     * side chat sends byte-identical prompts to the Host composer.
     */
    function formatQuoteBlock(text) {
      return text.replace(/\r\n?/gu, '\n').split('\n').map((line) => `> ${line}`).join('\n');
    }

    function normalizeQuoteTokens(tokens) {
      const result = [];
      const pushText = (text) => {
        if (text === '') return;
        const last = result[result.length - 1];
        if (last !== undefined && last.kind === 'text') last.text += text;
        else result.push({ kind: 'text', text });
      };
      for (const token of tokens) {
        if (token.kind !== 'quote') {
          pushText(token.text);
          continue;
        }
        const last = result.pop();
        if (last === undefined) {
          result.push(token);
          continue;
        }
        if (last.kind === 'quote') {
          // Keep the previous quote and put the separator text between the
          // two quote blocks.
          result.push(last);
          pushText(QUOTE_SEPARATOR);
        } else {
          const text = last.text.trimEnd();
          if (text !== '') pushText(`${text}${QUOTE_SEPARATOR}`);
        }
        result.push(token);
      }
      for (let index = 0; index < result.length; index++) {
        const token = result[index];
        if (token.kind !== 'quote') continue;
        const next = result[index + 1];
        if (next === undefined || next.kind === 'quote') continue;
        const text = next.text.trimStart();
        if (text === '') {
          // The separator we inserted between two quotes must survive.
          if (next.text === QUOTE_SEPARATOR && result[index + 2]?.kind === 'quote') continue;
          result.splice(index + 1, 1);
          index--;
          continue;
        }
        next.text = `${QUOTE_SEPARATOR}${text}`;
      }
      return result;
    }

    function serializeComposerSegments(segments) {
      const tokens = [];
      for (const segment of mergeComposerSegments(segments)) {
        tokens.push(segment.type === 'quote'
          ? { kind: 'quote', text: segment.text }
          : { kind: 'text', text: segment.text });
      }
      const first = tokens[0];
      if (first !== undefined && first.kind === 'text') first.text = first.text.trimStart();
      const last = tokens[tokens.length - 1];
      if (last !== undefined && last.kind === 'text') last.text = last.text.trimEnd();
      const output = [];
      for (const token of normalizeQuoteTokens(tokens)) {
        if (token.kind === 'quote') output.push(formatQuoteBlock(token.text));
        else if (token.text !== '') output.push(token.text);
      }
      return output.join('');
    }

    /** Quote chip mirroring the Host's QuotePreview markup and hover swap. */
    function createQuoteChip(text, removeLabel, onRemove, summary) {
      const display = quoteDisplayFor(text, summary);
      const chip = document.createElement('span');
      chip.className = 'sd-sidechat-quote';
      chip.setAttribute('data-sd-quote', '');
      chip.setAttribute('data-quote-preview', '');
      chip.setAttribute('data-removable', '');
      chip.setAttribute('data-sd-quote-text', text);
      if (display.summary !== undefined) {
        chip.setAttribute('data-sd-quote-summary', JSON.stringify(display.summary));
      }
      // The chip must be an atomic inline object: without this the caret can
      // enter it and the next keystrokes become blue children of the quote.
      chip.setAttribute('contenteditable', 'false');
      chip.setAttribute('spellcheck', 'false');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sd-sidechat-quote-remove';
      button.title = removeLabel;
      button.setAttribute('aria-label', removeLabel);
      button.innerHTML = '<span class="sd-sidechat-quote-mark" aria-hidden="true">\u201c</span>'
        + '<span class="sd-sidechat-quote-close" aria-hidden="true">\u00d7</span>';
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      button.addEventListener('keydown', (event) => { event.stopPropagation(); });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        onRemove(chip);
      });
      const source = document.createElement('span');
      source.className = 'sd-sidechat-quote-source';
      source.setAttribute('data-quote-preview-text', '');
      source.textContent = display.inline;
      source.title = display.tooltip;
      chip.append(button, source);
      return chip;
    }

    /** Nearest quote chip around a node, or null when the node is plain text. */
    function quoteChipOf(node) {
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return element?.closest('[data-sd-quote]') ?? null;
    }

    function collectComposerSegments(node) {
      const segments = [];
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          segments.push({ type: 'text', text: child.nodeValue ?? '' });
          continue;
        }
        if (child.nodeType !== 1) continue;
        if (child.hasAttribute('data-sd-quote')) {
          const rawSummary = child.getAttribute('data-sd-quote-summary');
          let summary;
          if (typeof rawSummary === 'string' && rawSummary !== '') {
            try { summary = normalizeQuoteSummary(JSON.parse(rawSummary)); } catch { summary = undefined; }
          }
          segments.push(summary === undefined
            ? { type: 'quote', text: child.getAttribute('data-sd-quote-text') ?? '' }
            : { type: 'quote', text: child.getAttribute('data-sd-quote-text') ?? '', summary });
          continue;
        }
        if (child.tagName === 'BR') {
          segments.push({ type: 'text', text: '\n' });
          continue;
        }
        segments.push(...collectComposerSegments(child));
      }
      return mergeComposerSegments(segments);
    }

    function renderComposerSegments(editor, segments, removeLabel, onRemove) {
      editor.textContent = '';
      const fragment = document.createDocumentFragment();
      for (const segment of mergeComposerSegments(segments)) {
        if (segment.type === 'quote') fragment.append(createQuoteChip(segment.text, removeLabel, onRemove, segment.summary));
        else fragment.append(document.createTextNode(segment.text));
      }
      editor.append(fragment);
    }

    /**
     * Better Sidebar can auto-create its task page when it sees a new subagent
     * session. A Plan B side chat is a hidden origin-subagent Session, so close
     * the task tab created around this start and return focus to the chat tab.
     * Never touches tabs that already existed before the start.
     */
    function suppressAutoTaskTabs(ctx, sessionId, before, childId) {
      const service = ctx.sidebarRight;
      if (service === undefined || service.openTabs === undefined) return;
      let stopped = false;
      let timer;
      const clean = () => {
        if (stopped) return;
        let tabs;
        try {
          tabs = service.openTabs.getSnapshot();
        } catch {
          return;
        }
        let closed = false;
        for (const tab of tabs) {
          if (tab.sessionId !== sessionId || before.has(tab.tabId)) continue;
          if (tab.kind === 'dsh-better-sidebar:subagent'
            || (tab.kind.startsWith('dsh-better-sidebar:') && /task|subagent|job/i.test(`${tab.kind} ${tab.contentId}`))) {
            try {
              service.close(tab.tabId);
              closed = true;
            } catch {
              // The tab may already be gone; ignore.
            }
          }
        }
        if (!closed) return;
        const encoded = encodeURIComponent(childId);
        const chat = tabs.find(tab => tab.sessionId === sessionId
          && tab.kind === 'subagentchat'
          && (tab.contentId.includes(encoded) || tab.contentId.includes(childId)));
        if (chat !== undefined) {
          try { service.focus(chat.tabId); } catch { /* focus is best effort */ }
        }
      };
      let dispose = () => {};
      try {
        dispose = service.openTabs.subscribe(clean);
      } catch {
        return;
      }
      clean();
      timer = setTimeout(() => {
        stopped = true;
        clearTimeout(timer);
        dispose();
      }, 20000);
    }

    /** Result of one route call, throwing a readable error on failure. */
    async function callApi(method, payload) {
      const base = typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : (typeof location !== 'undefined' ? location.href : 'http://dsh.invalid/');
      const url = new URL(`side-discussion/api/${method}`, base);
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-dsh-side-discussion': '1',
        },
        body: JSON.stringify(payload),
      });
      let data;
      try {
        data = await response.json();
      } catch {
        data = undefined;
      }
      if (!response.ok || data === undefined || data.ok !== true) {
        const message = data && data.error && data.error.message
          ? data.error.message
          : `HTTP ${response.status}`;
        const error = new Error(message);
        if (data && data.error && typeof data.error.code === 'string') error.code = data.error.code;
        throw error;
      }
      return data;
    }

    /** Friendly copy for a failed start/save. */
    function requestErrorText(error, t) {
      const message = String(error && error.message ? error.message : error);
      if (/depth|delegation/i.test(message)) return t('launcher.depth');
      if (/limit|capacity|maxActive/i.test(message)) return t('launcher.limit');
      return t('launcher.error');
    }

    /** Remember a baseline without growing without bound. */
    function rememberBaseline(childId, seq) {
      if (!snapshotBaselines.has(childId) && snapshotBaselines.size >= BASELINE_LIMIT) {
        const oldest = snapshotBaselines.keys().next().value;
        if (oldest !== undefined) snapshotBaselines.delete(oldest);
      }
      snapshotBaselines.set(childId, seq);
    }

    /**
     * Read Chat nodes in display order. 0.3 exposes the legacy flat array
     * (`snapshot.legacy.nodes`); 0.4 keeps only the keyed `order` + `nodes`
     * store. The rest of the side-chat view works on this normalized list.
     */
    function chatNodes(snapshot) {
      if (snapshot === null || typeof snapshot !== 'object') return [];
      if (Array.isArray(snapshot.order) && snapshot.nodes !== null && typeof snapshot.nodes === 'object'
        && typeof snapshot.nodes.get === 'function') {
        const nodes = [];
        for (const key of snapshot.order) {
          const node = snapshot.nodes.get(key);
          if (node !== null && typeof node === 'object') nodes.push(node);
        }
        return nodes;
      }
      const legacyNodes = snapshot.legacy && snapshot.legacy.nodes;
      return Array.isArray(legacyNodes) ? legacyNodes : [];
    }

    /** 0.4 calls the assistant row `assistant-step`; 0.3 calls it `assistant`. */
    function isAssistantNode(node) {
      return node !== null && typeof node === 'object'
        && (node.kind === 'assistant' || node.kind === 'assistant-step');
    }

    /** Durable message id of a finalized assistant node across both Chat shapes. */
    function assistantMessageId(node) {
      if (!isAssistantNode(node)) return undefined;
      const id = node.kind === 'assistant-step'
        ? node.data && node.data.finalNode && node.data.finalNode.messageId
        : node.messageId;
      return typeof id === 'string' ? id : undefined;
    }

    /** Assistant text blocks, on the 0.3 node or its 0.4 `data` payload. */
    function assistantBlocks(node) {
      if (!isAssistantNode(node)) return [];
      const blocks = node.kind === 'assistant-step' ? node.data && node.data.blocks : node.blocks;
      return Array.isArray(blocks) ? blocks : [];
    }

    /** Readable text from one assistant node. */
    function assistantTextOf(node) {
      const parts = [];
      for (const block of assistantBlocks(node)) {
        if (block !== null && typeof block === 'object' && block.kind === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
      return parts.join('').trim();
    }

    /** Find the assistant node for one durable message id. */
    function findAssistantNode(snapshot, messageId) {
      const nodes = chatNodes(snapshot);
      for (let index = nodes.length - 1; index >= 0; index--) {
        const node = nodes[index];
        if (assistantMessageId(node) === messageId) return node;
      }
      return undefined;
    }

    /** Text of the user message that preceded one assistant reply. */
    function questionBefore(snapshot, assistantNode) {
      const nodes = chatNodes(snapshot);
      if (assistantNode === undefined) return '';
      let limit = nodes.indexOf(assistantNode);
      if (limit < 0) {
        const messageId = assistantMessageId(assistantNode);
        limit = nodes.findIndex((node) => assistantMessageId(node) === messageId);
      }
      if (limit < 0) return '';
      for (let index = limit - 1; index >= 0; index--) {
        const node = nodes[index];
        if (node === null || typeof node !== 'object' || node.kind !== 'user') continue;
        const content = Array.isArray(node.content)
          ? node.content
          : (node.data && Array.isArray(node.data.content) ? node.data.content : []);
        const parts = [];
        for (const block of content) {
          if (block !== null && typeof block === 'object'
            && block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
        }
        const text = parts.join('').trim();
        if (text !== '') return text;
      }
      return '';
    }

    /** Highest event seq in the currently loaded chat window. */
    function highestSeq(snapshot) {
      let max = 0;
      for (const node of chatNodes(snapshot)) {
        const candidates = [
          node.seq,
          node.anchorSeq,
          node.data && node.data.finalNode && node.data.finalNode.seq,
        ];
        for (const candidate of candidates) {
          const seq = candidate === undefined ? NaN : Number(candidate);
          if (Number.isFinite(seq) && seq > max) max = seq;
        }
      }
      return max;
    }

    /** Latest finalized assistant message id in the loaded window. */
    function latestAssistantMessageId(snapshot) {
      const nodes = chatNodes(snapshot);
      for (let index = nodes.length - 1; index >= 0; index--) {
        const messageId = assistantMessageId(nodes[index]);
        if (messageId !== undefined) return messageId;
      }
      return undefined;
    }

    /** Chat-bubble-with-clock glyph used by the entry and guide card. */
    function SideDiscussionIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M4.75 6.25A2.5 2.5 0 0 1 7.25 3.75h9.5a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-4.9l-4.05 3.02a.75.75 0 0 1-1.2-.6v-2.42h-.1a2.5 2.5 0 0 1-2.5-2.5v-7.5Z',
        stroke: 'currentColor',
        strokeWidth: '1.6',
        strokeLinejoin: 'round',
      }),
      h('circle', { cx: '12', cy: '9.75', r: '2.9', stroke: 'currentColor', strokeWidth: '1.6' }),
      h('path', {
        d: 'M12 8.3v1.6l1.15.85',
        stroke: 'currentColor',
        strokeWidth: '1.6',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    /** Arrow-into-chat glyph for the forward action. */
    function ForwardIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', { d: 'M4 12h9.5', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round' }),
      h('path', {
        d: 'm10.5 8.5 3.5 3.5-3.5 3.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M15.5 4.75h2.25A2.25 2.25 0 0 1 20 7v10a2.25 2.25 0 0 1-2.25 2.25H15.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }));
    }

    /** Down-into-tray glyph for saving the sub-session. */
    function SaveIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M12 4.5v9.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'm8.5 10.5 3.5 3.5 3.5-3.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M5 15.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }));
    }

    /** Clock-arrow glyph for the inherited-history toggle. */
    function HistoryIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M4.5 12a7.5 7.5 0 1 1 2.2 5.3',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M4.5 16.5v-4.5h4.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M12 8.5v4l2.5 1.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    const CSS = `
.sd-root { display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0; color: var(--dsw-alias-label-primary); }
.sd-root > * { min-width: 0; min-height: 0; }
.sd-launcher { box-sizing: border-box; width: 100%; height: 100%; overflow: auto; padding: 16px 14px 24px; display: flex; flex-direction: column; gap: 12px; }
.sd-launcher-head { display: flex; align-items: flex-start; gap: 10px; }
.sd-launcher-icon { width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); flex: none; }
.sd-launcher-title { margin: 0; font-size: 15px; line-height: 1.35; font-weight: 600; }
.sd-launcher-desc { margin: 2px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sd-launcher-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-chip { min-width: 0; max-width: 100%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 2px 8px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-card { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.sd-input { box-sizing: border-box; width: 100%; min-height: 104px; max-height: 260px; resize: vertical; border: 0; outline: 0; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.55; padding: 2px 2px 0; }
.sd-input::placeholder { color: var(--dsw-alias-label-secondary); }
.sd-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sd-hint { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-button { appearance: none; border: 1px solid transparent; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 500; height: 30px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; white-space: nowrap; }
.sd-button-primary { background: var(--dsw-alias-button-primary-fill, #4f6ef7); color: var(--dsw-alias-label-primary-foreground, #fff); }
.sd-button-primary:hover:not(:disabled) { filter: brightness(1.06); }
.sd-button-ghost { background: transparent; color: var(--dsw-alias-label-secondary); }
.sd-button-ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-button:disabled { opacity: .55; cursor: default; }
.sd-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-launcher-note { margin: 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.sd-error { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.sd-action, .sd-tool { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; cursor: pointer; padding: 0; }
.sd-action:hover, .sd-tool:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-action:focus-visible, .sd-tool:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-tool:disabled { opacity: .5; cursor: default; }
.sd-tool-inline { margin-right: 2px; }
.sd-readonly-badge { appearance: none; display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1; white-space: nowrap; cursor: pointer; }
.sd-readonly-badge:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-readonly-badge:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-readonly-badge:disabled { opacity: .55; cursor: default; }
.sd-readonly-badge-editable { color: var(--dsw-alias-state-success-primary, #2f9e44); border-color: var(--dsw-alias-state-success-primary, #2f9e44); }
.sd-readonly-badge-editable:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-success-primary, #2f9e44); }
.sd-readonly-error { font-size: 10px; color: var(--dsw-alias-state-error-primary); }
.sd-sidechat-composer { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.sd-sidechat-composer[data-sd-dragging] { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.sd-sidechat-drop-hint { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-brand-primary); }
.sd-sidechat-input-row { display: flex; gap: 8px; align-items: flex-end; }
.sd-sidechat-attach { appearance: none; flex: none; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sd-sidechat-attach:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-sidechat-attach:disabled { opacity: .5; cursor: default; }
.sd-sidechat-attachments { display: flex; flex-wrap: wrap; gap: 6px; }
.sd-sidechat-attachment { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 4px 2px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-attachment-name { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-sidechat-attachment-remove { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; font-size: 12px; line-height: 1; padding: 0 2px; }
.sd-sidechat-attachment-remove:hover { color: var(--dsw-alias-state-error-primary); }
.sd-sidechat-input-wrap { position: relative; display: flex; flex-direction: column; gap: 4px; flex: 1 1 auto; min-width: 0; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.sd-sidechat-input-wrap:focus-within { border-color: var(--dsw-alias-brand-primary); }
.sd-sidechat-input-host { width: 100%; min-width: 0; }
.sd-sidechat-input { box-sizing: border-box; display: block; width: 100%; min-height: 24px; max-height: 160px; overflow-y: auto; border: 0; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; padding: 0; outline: none; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
.sd-sidechat-placeholder { position: absolute; top: 6px; left: 8px; right: 40px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); pointer-events: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-sidechat-quote { display: inline-flex; align-items: baseline; gap: 4px; box-sizing: border-box; max-width: min(80%, 300px); margin: 0; padding: 0; vertical-align: baseline; color: var(--dsw-alias-state-business-primary, #4f6ef7); font-size: 13px; line-height: 20px; }
.sd-sidechat-quote-source { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: inherit; }
.sd-sidechat-quote-remove { display: grid; place-items: center; align-self: center; flex: none; width: 16px; height: 16px; padding: 0; border: none; border-radius: 50%; background: transparent; color: inherit; font: inherit; cursor: pointer; user-select: none; }
.sd-sidechat-quote-mark, .sd-sidechat-quote-close { grid-area: 1 / 1; transition: opacity 120ms ease; line-height: 1; }
.sd-sidechat-quote-mark { font-size: 15px; font-weight: 600; }
.sd-sidechat-quote-close { opacity: 0; font-size: 14px; }
.sd-sidechat-quote:hover .sd-sidechat-quote-mark, .sd-sidechat-quote:focus-within .sd-sidechat-quote-mark { opacity: 0; }
.sd-sidechat-quote:hover .sd-sidechat-quote-close, .sd-sidechat-quote:focus-within .sd-sidechat-quote-close { opacity: 1; }
@media (hover: none) { .sd-sidechat-quote-mark { opacity: 0; } .sd-sidechat-quote-close { opacity: 1; } }
.sd-sidechat-send { appearance: none; height: 36px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--dsw-alias-button-primary-fill, #4f6ef7); color: var(--dsw-alias-label-primary-foreground, #fff); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.sd-sidechat-send:hover:not(:disabled) { filter: brightness(1.06); }
.sd-sidechat-send:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-sidechat-send:disabled { opacity: .5; cursor: default; }
.sd-sidechat-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sd-sidechat-stop { appearance: none; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 6px; background: transparent; color: var(--dsw-alias-state-error-primary); font: inherit; font-size: 11px; cursor: pointer; }
.sd-sidechat-note { margin-left: auto; font-size: 10px; line-height: 1.3; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model select { height: 24px; max-width: 170px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; padding: 0 6px; outline: none; }
.sd-sidechat-model select:hover:not(:disabled) { border-color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-sidechat-model select:disabled { opacity: .55; cursor: default; }
.sd-sidechat-error { margin: 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); }
.sd-tool-failed { color: var(--dsw-alias-state-error-primary); }
.sd-save-button { appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); height: 24px; border-radius: 6px; padding: 0 8px; display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; line-height: 1; cursor: pointer; white-space: nowrap; }
.sd-save-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-save-button:disabled { opacity: .55; cursor: default; }
.sd-save-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-history-button { appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); height: 24px; border-radius: 6px; padding: 0 8px; display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; line-height: 1; cursor: pointer; white-space: nowrap; }
.sd-history-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-history-button:disabled { opacity: .55; cursor: default; }
.sd-history-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-save-failed { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.sd-save-error { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 1.3; color: var(--dsw-alias-state-error-primary); }
.sd-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, .42); pointer-events: auto; }
.sd-dialog { box-sizing: border-box; width: min(600px, calc(100vw - 32px)); max-height: calc(100vh - 48px); display: flex; flex-direction: column; overflow: hidden; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; box-shadow: 0 20px 60px rgba(0, 0, 0, .3); padding: 0; --sd-control-border: color-mix(in srgb, var(--dsw-alias-label-primary) 28%, transparent); --sd-control-bg: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); --sd-control-border-hover: color-mix(in srgb, var(--dsw-alias-label-primary) 45%, transparent); --sd-control-bg-hover: color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); }
.sd-dialog-head { flex: none; padding: 16px 20px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sd-dialog-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 4px 20px 12px; }
.sd-dialog-foot { flex: none; position: sticky; bottom: 0; padding: 10px 20px 14px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-overlay); }
.sd-section { padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.sd-section:first-child { border-top: 0; padding-top: 4px; }
.sd-dialog-title { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.4; }
.sd-dialog-desc { margin: 0 0 6px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sd-target { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-textarea { box-sizing: border-box; width: 100%; min-height: 160px; resize: vertical; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.55; padding: 10px 12px; outline: none; }
.sd-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.sd-confirm { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 2px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sd-confirm input { margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.sd-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.sd-sent { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-success-primary); }
.sd-field-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sd-field-head-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.sd-ghost-button { appearance: none; height: 28px; padding: 0 10px; border: 1px solid var(--sd-control-border); border-radius: 6px; background: var(--sd-control-bg); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; }
.sd-ghost-button:hover:not(:disabled) { background: var(--sd-control-bg-hover); border-color: var(--sd-control-border-hover); }
.sd-ghost-button:disabled { opacity: .55; cursor: default; }
.sd-handoff-fields { display: flex; flex-direction: column; gap: 10px; margin: 0 0 10px; }
.sd-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0 0 8px; }
.sd-tab { appearance: none; height: 38px; padding: 0 8px; border: 1px solid var(--sd-control-border); border-radius: 10px; background: var(--sd-control-bg); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; }
.sd-tab:hover:not(:disabled) { background: var(--sd-control-bg-hover); border-color: var(--sd-control-border-hover); }
.sd-tab-active { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.sd-tab:disabled { opacity: .55; cursor: default; }
.sd-tab-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: 1; flex: none; }
.sd-intent-desc { margin: 0 0 8px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
@media (max-width: 560px) { .sd-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.sd-textarea-short { min-height: 72px; }
.sd-field-actions { display: flex; justify-content: flex-end; }
.sd-small-button { appearance: none; height: 24px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.sd-small-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-small-button:disabled { opacity: .55; cursor: default; }
.sd-acceptance-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
.sd-acceptance-row .sd-input { flex: 1 1 auto; min-width: 0; height: 30px; }
.sd-acceptance-row .sd-small-button { flex: 0 0 auto; white-space: nowrap; min-width: 48px; height: 30px; padding: 0 10px; }
.sd-advanced { margin: 0; border: 0; border-top: 1px dashed var(--dsw-alias-border-l1); border-radius: 0; background: transparent; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-advanced summary { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 2px; cursor: pointer; list-style: none; font-weight: 500; }
.sd-advanced summary::-webkit-details-marker { display: none; }
.sd-advanced summary::before { content: '▸'; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.sd-advanced[open] summary::before { content: '▾'; }
.sd-advanced summary:hover { background: var(--dsw-alias-bg-layer-2); }
.sd-advanced-optional { margin-left: auto; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.sd-advanced .sd-textarea { width: calc(100% - 4px); margin: 6px 2px 8px; }
.sd-advanced .sd-hint { margin: 0 2px 8px; }
.sd-preview { margin: 10px 0; padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.sd-preview-label { margin-bottom: 4px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-preview-text { margin: 0; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.sd-preview-ok { margin: 6px 0 0; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-state-success-primary); }
.sd-preview-actions { display: flex; margin-top: 10px; }
.sd-dialog .sd-input { min-height: 30px; max-height: 30px; height: 30px; resize: none; padding: 0 8px; }
.sd-dialog .sd-hint { white-space: normal; overflow: visible; text-overflow: clip; }
.sd-send-note { display: block; margin-top: 6px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); white-space: normal; }
.sd-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sd-field-grow { flex: 1 1 auto; }
.sd-field-label { font-size: 12px; line-height: 1.3; color: var(--dsw-alias-label-primary); font-weight: 500; }
.sd-select, .sd-input { box-sizing: border-box; height: 30px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; padding: 0 8px; outline: none; }
.sd-select:focus, .sd-input:focus { border-color: var(--dsw-alias-brand-primary); }
.sd-handoff-card { box-sizing: border-box; margin: 6px 0 8px; padding: 10px 12px; max-width: min(760px, 100%); border: 1px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-brand-primary); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-handoff-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sd-handoff-title { font-size: 12px; font-weight: 600; line-height: 1.4; }
.sd-handoff-badge { font-size: 10px; line-height: 1.4; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.sd-handoff-intent-continue, .sd-handoff-intent-delegate, .sd-handoff-intent-ask { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.sd-handoff-summary { margin: 6px 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.sd-handoff-actions { display: flex; flex-wrap: wrap; justify-content: flex-start; gap: 8px; align-items: center; margin-top: 6px; }
.sd-handoff-button, .sd-handoff-link { appearance: none; height: 26px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.sd-handoff-button { height: 28px; padding: 0 12px; color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); font-weight: 600; }
.sd-handoff-link { background: var(--dsw-alias-bg-layer-1); }
.sd-handoff-link:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-label-secondary); }
.sd-handoff-button:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); }
.sd-handoff-button:disabled { opacity: .55; cursor: default; }
.sd-handoff-done { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); font-size: 11px; color: var(--dsw-alias-state-success-primary); }
.sd-handoff-hint { margin: 6px 0 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); }
.sd-handoff-error { margin: 6px 0 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); }
.sd-handoff-preview { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l1); }
.sd-handoff-preview-label { margin: 0 0 4px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-handoff-preview-text { margin: 0; max-height: 180px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-size: 11px; line-height: 1.45; }
.sd-transcript-field { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px; background: var(--dsw-alias-bg-layer-1); }
.sd-transcript-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sd-transcript-panel { margin-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 8px; }
.sd-transcript-controls { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.sd-transcript-list { max-height: 320px; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px 0; }
.sd-transcript-turn { border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; padding: 6px; }
.sd-transcript-turn-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); margin-bottom: 4px; }
.sd-transcript-card { display: flex; align-items: flex-start; gap: 6px; padding: 4px; border-radius: 4px; cursor: pointer; }
.sd-transcript-card:hover { background: var(--dsw-alias-bg-layer-2); }
.sd-transcript-card input { margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.sd-transcript-role { flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); min-width: 32px; }
.sd-transcript-truncated { flex: none; font-size: 10px; color: var(--dsw-alias-state-warning-primary, #b26a00); }
.sd-transcript-text { margin: 0; min-width: 0; flex: 1 1 auto; max-height: 120px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.sd-transcript-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
.sd-transcript-mode { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-optional-chip { padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary); font-weight: 400; }
.sd-preview-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sd-preview-secondary { appearance: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--sd-control-border); border-radius: 6px; background: var(--sd-control-bg); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; }
.sd-preview-secondary:hover:not(:disabled) { background: var(--sd-control-bg-hover); border-color: var(--sd-control-border-hover); }
.sd-preview-secondary:disabled { opacity: .55; cursor: default; }
.sd-preview-hint { margin: 4px 0 0; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-preview-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sd-summary-head { display: flex; align-items: baseline; justify-content: flex-start; flex-wrap: wrap; gap: 8px; }
.sd-summary-hint { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-summary-note { margin: 2px 0 0; font-size: 10px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-summary-head .sd-small-button { margin-left: auto; }
.sd-envelope { margin: 6px 0 0; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-handoff-notice { display: flex; align-items: flex-start; gap: 8px; padding: 8px; border: 1px solid var(--dsw-alias-brand-primary); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.sd-handoff-notice-text { flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.sd-handoff-notice-text strong { font-size: 11px; color: var(--dsw-alias-brand-primary); }
.sd-handoff-notice .sd-small-button { flex: none; }
[data-sd-handoff-row] [class*="userStack"] { display: none !important; }
[data-sd-handoff-row] [data-message-bubble] { display: none !important; }
[data-sd-handoff-row] > [class*="actions"] { display: none !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] [class*="userStack"] { display: flex !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] [data-message-bubble] { display: block !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] > [class*="actions"] { display: flex !important; }
[data-sd-handoff-row][data-sd-handoff-foreign] { display: none !important; }
.sd-archive { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; padding: 10px; box-sizing: border-box; }
.sd-archive-search { display: flex; gap: 6px; }
.sd-archive-input { flex: 1 1 auto; min-width: 0; height: 30px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 0 8px; font: inherit; font-size: 12px; outline: none; }
.sd-archive-input:focus { border-color: var(--dsw-alias-brand-primary); }
.sd-archive-button { appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); height: 28px; border-radius: 6px; padding: 0 8px; font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap; }
.sd-archive-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-archive-button:disabled { opacity: .55; cursor: default; }
.sd-archive-note { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.sd-archive-list { display: flex; flex-direction: column; gap: 4px; overflow: auto; flex: 0 1 45%; min-height: 80px; }
.sd-archive-item { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer; }
.sd-archive-item:hover, .sd-archive-item[data-sd-archive-selected] { background: var(--dsw-alias-bg-layer-2); }
.sd-archive-item-title { font-size: 12px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-archive-item-meta { font-size: 10px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-archive-badge { display: inline-block; margin-left: 4px; padding: 0 4px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10px; }
.sd-archive-detail { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.sd-archive-detail-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.sd-archive-transcript { flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0; padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); white-space: pre-wrap; word-break: break-word; font: inherit; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.sd-archive-empty { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); padding: 8px 0; }
.sd-archive-error { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-state-error-primary); }
`;

    /** Scoped style block; every selector is unique to this plugin. */
    function Styles() { return h('style', null, CSS); }

    /** Read-only search over the plugin's own side-chat archive. */
    function createArchivePage(ctx, t) {
      return function SideDiscussionArchivePage() {
        const [entries, setEntries] = useState([]);
        const [matches, setMatches] = useState(undefined);
        const [query, setQuery] = useState('');
        const [selected, setSelected] = useState(undefined);
        const [transcript, setTranscript] = useState('');
        const [loading, setLoading] = useState(true);
        const [busyId, setBusyId] = useState(undefined);
        const [error, setError] = useState('');

        const load = async () => {
          try {
            const result = await callApi('archive-list', {});
            setEntries(Array.isArray(result.entries) ? result.entries : []);
            setError('');
          } catch (caught) {
            setError(String(caught?.message ?? caught));
          } finally {
            setLoading(false);
          }
        };

        useEffect(() => { void load(); }, []);

        const search = async (event) => {
          event?.preventDefault?.();
          const text = query.trim();
          if (text === '') {
            setMatches(undefined);
            return;
          }
          try {
            const result = await callApi('archive-search', { q: text, limit: 50 });
            setMatches(Array.isArray(result.matches) ? result.matches : []);
            setError('');
          } catch (caught) {
            setError(String(caught?.message ?? caught));
          }
        };

        const open = async (childId) => {
          try {
            const result = await callApi('archive-read', { childId });
            setSelected(result.meta ?? { childId });
            setTranscript(typeof result.transcript === 'string' ? result.transcript : '');
            setError('');
          } catch (caught) {
            setError(String(caught?.message ?? caught));
          }
        };

        const scheduleDelete = async (childId) => {
          if (typeof window !== 'undefined' && typeof window.confirm === 'function'
            && !window.confirm(t('archive.delete') + '?')) return;
          setBusyId(childId);
          try {
            await callApi('archive-delete', { childId, confirm: true });
            await load();
            setError('');
          } catch (caught) {
            setError(String(caught?.message ?? caught));
          } finally {
            setBusyId(undefined);
          }
        };

        const effectiveEntries = matches !== undefined
          ? matches.map((match) => {
            const known = entries.find((entry) => entry.childId === match.childId);
            return { ...known, ...match };
          })
          : entries;
        const shown = effectiveEntries;

        return h(React.Fragment, null,
          h(Styles),
          h('div', { className: 'sd-archive' },
            h('div', { className: 'sd-archive-search' },
              h('input', {
                className: 'sd-archive-input',
                type: 'search',
                value: query,
                placeholder: t('archive.placeholder'),
                onChange: (event) => setQuery(event.target.value),
                onKeyDown: (event) => { if (event.key === 'Enter') void search(event); },
              }),
              h('button', {
                type: 'button',
                className: 'sd-archive-button',
                onClick: (event) => { void search(event); },
              }, t('archive.guide.title')),
            ),
            h('div', { className: 'sd-archive-note' }, t('archive.onlyOwn')),
            loading ? h('div', { className: 'sd-archive-empty' }, t('archive.loading')) : null,
            error !== '' ? h('div', { className: 'sd-archive-error' }, t('archive.error') + ' ' + error) : null,
            shown.length === 0 && !loading
              ? h('div', { className: 'sd-archive-empty' }, t('archive.empty'))
              : h('div', { className: 'sd-archive-list' }, shown.map((entry) => h('button', {
                key: entry.childId,
                type: 'button',
                className: 'sd-archive-item',
                'data-sd-archive-selected': selected?.childId === entry.childId ? '' : undefined,
                onClick: () => { void open(entry.childId); },
              },
              h('span', { className: 'sd-archive-item-title' },
                entry.title ?? entry.childId,
                entry.adopted ? h('span', { className: 'sd-archive-badge' }, t('archive.adopted')) : null,
                entry.pendingDelete || entry.deleteRequested
                  ? h('span', { className: 'sd-archive-badge' }, t('archive.pendingDelete'))
                  : null),
              h('span', { className: 'sd-archive-item-meta' },
                (entry.archivedAt === undefined ? '' : new Date(entry.archivedAt).toLocaleString())
                + ' · ' + (entry.ownEventCount ?? 0) + ' events'
                + (entry.snippet === undefined ? '' : ' · ' + entry.snippet)),
              ))),
            selected !== undefined
              ? h('div', { className: 'sd-archive-detail' },
                h('div', { className: 'sd-archive-detail-head' },
                  selected.adopted === true
                    ? h('button', {
                      type: 'button',
                      className: 'sd-archive-button',
                      disabled: busyId !== undefined || selected.pendingDelete === true || selected.deleteRequested === true,
                      onClick: () => { void scheduleDelete(selected.childId); },
                    }, busyId === selected.childId ? t('archive.deleteBusy') : t('archive.delete'))
                    : null,
                  selected.parentSessionId !== undefined
                    ? h('button', {
                      type: 'button',
                      className: 'sd-archive-button',
                      onClick: () => {
                        try { ctx.uiWorkspace?.openSession?.(selected.parentSessionId); } catch { /* parent may be gone */ }
                      },
                    }, t('archive.openParent'))
                    : null,
                ),
                h('pre', { className: 'sd-archive-transcript' },
                  transcript === '' ? t('archive.emptyTranscript') : transcript),
              )
              : null,
          ),
        );
      };
    }

    /** Guide-opened page: create an empty thread and replace itself with it. */
    function createLauncher(ctx, t) {
      return function SideDiscussionLauncher({ useTabInfo, useSession, sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const { tab } = useTabInfo();
        const subagent = useSession((state) => state.subagent);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const started = useRef(false);
        const start = async (force) => {
          if (busy || (started.current && force !== true)) return;
          started.current = true;
          setBusy(true);
          setError('');
          if (sessionId === undefined) {
            setError(tt('launcher.error'));
            setBusy(false);
            return;
          }
          if (subagent !== null && subagent !== undefined) {
            setError(tt('launcher.depth'));
            setBusy(false);
            return;
          }
          let before;
          try {
            before = new Set((ctx.sidebarRight.openTabs?.getSnapshot?.() ?? [])
              .filter((item) => item.sessionId === sessionId)
              .map((item) => item.tabId));
          } catch {
            before = new Set();
          }
          try {
            const result = await callApi('create', { parentSessionId: sessionId, text: '' });
            if (tab.signal.aborted) return;
            rememberChild(result.childSessionId, sessionId, result.firstOwnTurn, true);
            tab.actions.openResource(
              childChatAddress(result.childSessionId, sessionId),
              { replaceTab: true },
            );
            suppressClose(result.childSessionId);
            suppressAutoTaskTabs(ctx, sessionId, before, result.childSessionId);
          } catch (cause) {
            console.warn('[side-discussion] could not open the new side chat:', cause);
            setError(requestErrorText(cause, t));
          } finally {
            setBusy(false);
          }
        };
        useEffect(() => {
          void start();
        }, []);
        return h('div', { className: 'sd-root', 'data-side-discussion-launcher': '' },
          h(Styles),
          h('div', { className: 'sd-launcher' },
            error === ''
              ? h('p', { className: 'sd-launcher-note' }, tt('launcher.opening'))
              : h(React.Fragment, null,
                h('p', { className: 'sd-error', role: 'alert' }, error),
                h('button', {
                  type: 'button',
                  className: 'sd-button sd-button-primary',
                  disabled: busy,
                  onClick: () => { void start(true); },
                }, tt('launcher.retry')))));
      };
    }

    /** Composer entry button in the main session. */
    function createEntry(ctx, t, options = {}) {
      /** The composer-row copy only covers a session that has no reply yet. */
      const blankOnly = options.blankOnly === true;
      return function SideDiscussionEntry({ messageId, sessionId, useSession, useChat, t: injectedT }) {
        const tt = injectedT || t;
        const subagent = useSession((state) => state.subagent);
        const running = useSession((state) => state.running);
        const latest = useChat((snapshot) => latestAssistantMessageId(snapshot));
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        if (subagent !== null && subagent !== undefined) return null;
        // The dock entry is the blank-session fallback; the action-row entry is
        // the only one shown once a finalized assistant message exists. While
        // the main session is running, the action row is not dependable (the
        // turn is streaming), so keep the entry reachable on the composer dock
        // instead of hiding both.
        if (messageId === undefined) {
          if (blankOnly) {
            if (latest !== undefined || running) return null;
          } else if (latest !== undefined && !running) return null;
        } else if (running || latest !== messageId) {
          return null;
        }
        const inline = messageId !== undefined;
        const startNew = async () => {
          if (busy || sessionId === undefined) return;
          setBusy(true);
          setError('');
          let before;
          try {
            before = new Set((ctx.sidebarRight.openTabs?.getSnapshot?.() ?? [])
              .filter((item) => item.sessionId === sessionId)
              .map((item) => item.tabId));
          } catch {
            before = new Set();
          }
          try {
            // Create the empty thread immediately so the tab opens with the
            // same conversation composer (bottom-docked, all controls visible)
            // that the thread uses after it starts.
            const result = await callApi('create', { parentSessionId: sessionId, text: '' });
            rememberChild(result.childSessionId, sessionId, result.firstOwnTurn, true);
            ctx.sidebarRight.openResource(
              childChatAddress(result.childSessionId, sessionId),
              { preferNewPane: true },
            );
            suppressClose(result.childSessionId);
            suppressAutoTaskTabs(ctx, sessionId, before, result.childSessionId);
          } catch (cause) {
            console.warn('[side-discussion] could not create the side chat:', cause);
            setError(requestErrorText(cause, t));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: inline ? 'sd-tool sd-tool-inline' : 'sd-tool',
            title: error !== '' ? error : tt('entry.label'),
            'aria-label': tt('entry.label'),
            disabled: busy,
            'data-side-discussion-entry': inline ? 'inline' : 'dock',
            onClick: () => { void startNew(); },
          }, h(SideDiscussionIcon, { size: 16 })));
      };
    }

    /** Read-only policy badge in the sub-session composer. */
    function createReadOnlyBadge(ctx, t) {
      return function SideDiscussionReadOnlyBadge({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const [editable, setEditable] = useState(false);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        useEffect(() => {
          if (parentId === undefined) return undefined;
          let cancelled = false;
          callApi('permissions', { childSessionId: sessionId, parentSessionId: parentId })
            .then((data) => {
              if (cancelled) return;
              if (data.editable === true) editableThreads.add(sessionId);
              setEditable(data.editable === true);
            })
            .catch((cause) => {
              console.warn('[side-discussion] could not read the side chat permission:', cause);
            });
          return () => { cancelled = true; };
        }, [sessionId, parentId]);
        if (parentId === undefined) return null;
        const toggle = async () => {
          if (busy) return;
          const next = !editable;
          if (next && typeof window !== 'undefined' && !window.confirm(tt('readonly.enableConfirm'))) return;
          setBusy(true);
          setError('');
          try {
            await callApi('set-editable', { childSessionId: sessionId, parentSessionId: parentId, editable: next, confirmed: true });
            if (next) editableThreads.add(sessionId);
            else editableThreads.delete(sessionId);
            setEditable(next);
          } catch (cause) {
            console.warn('[side-discussion] could not change the side chat permission:', cause);
            setError(tt('readonly.failed'));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: editable ? 'sd-readonly-badge sd-readonly-badge-editable' : 'sd-readonly-badge',
            title: editable ? tt('readonly.disable') : tt('readonly.enable'),
            disabled: busy,
            onClick: () => { void toggle(); },
            'data-side-discussion-readonly': editable ? 'editable' : 'readonly',
          }, editable ? tt('readonly.editable') : tt('readonly.badge')),
          error === '' ? null : h('span', { className: 'sd-readonly-error' }, error));
      };
    }

    /** Save button in the sub-session's composer. */
    function createSave(ctx, t) {
      return function SideDiscussionSave({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const [busy, setBusy] = useState(false);
        const [failed, setFailed] = useState(false);
        const [failure, setFailure] = useState('');
        if (parentId === undefined) return null;
        const save = async () => {
          if (busy) return;
          setBusy(true);
          setFailed(false);
          setFailure('');
          const branchSessionId = newBranchId();
          if (!updateChildRow(sessionId, { state: 'saving', branchSessionId })) {
            setFailed(true);
            setFailure(tt('save.failed'));
            return;
          }
          try {
            const result = await callApi('save', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              branchSessionId,
            });
            clearHandoffNotice(sessionId);
            const tabs = ctx.sidebarRight?.openTabs?.getSnapshot?.() ?? [];
            const sourceTab = tabs.find((tab) => tab.kind === 'subagentchat'
              && tab.sessionId === parentId
              && `${tab.contentId ?? ''}`.includes(sessionId));
            if (sourceTab !== undefined) {
              if (typeof ctx.sidebarRight?.close !== 'function') {
                setFailed(true);
                setFailure(tt('save.closeFailed'));
                return;
              }
              try {
                suppressClose(sessionId);
                ctx.sidebarRight.close(sourceTab.tabId);
              } catch (error) {
                console.warn('[side-discussion] could not close the source tab:', error);
                setFailed(true);
                setFailure(tt('save.closeFailed'));
                return;
              }
            }
            updateChildRow(sessionId, {
              state: 'closed',
              savedAs: result.sessionId,
              branchSessionId: result.sessionId,
            });
            try {
              const reference = ctx.sessions.retain(result.sessionId, { source: 'sideDiscussion' });
              try {
                await reference.ready;
              } finally {
                reference.release();
              }
            } catch (error) {
              console.warn('[side-discussion] could not retain the saved session:', error);
            }
            if (ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function') {
              ctx.uiWorkspace.openSession(result.sessionId);
            }
          } catch (error) {
            updateChildRow(sessionId, { state: 'open', branchSessionId: undefined });
            console.warn('[side-discussion] could not save the side chat:', error);
            setFailed(true);
            setFailure(error && error.code === 'child-empty'
              ? tt('save.empty')
              : String(error && error.message ? error.message : error));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: `sd-save-button${failed ? ' sd-save-failed' : ''}`,
            title: failed ? `${tt('save.failed')} ${failure}` : tt('save.action'),
            'aria-label': tt('save.action'),
            disabled: busy,
            'data-side-discussion-save': '',
            onClick: (event) => {
              event.preventDefault();
              event.stopPropagation();
              void save();
            },
          }, h(SaveIcon, { size: 14 }), h('span', null, busy ? tt('save.busy') : tt('save.short'))),
          failed ? h('span', { className: 'sd-save-error', title: failure }, failure || tt('save.failed')) : null);
      };
    }

    /** Collapse the inherited seed turns while keeping them model-visible. */
    function createHistoryToggle(ctx, t) {
      return function SideDiscussionHistoryToggle({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const first = childFirstTurns.get(sessionId);
        const collapsed = useSyncExternalStore(
          subscribeHistory,
          () => historyIsCollapsed(sessionId),
          () => historyIsCollapsed(sessionId),
        );
        const buttonRef = useRef(null);
        useEffect(() => {
          if (first === undefined || first <= 1) return undefined;
          const node = buttonRef.current;
          if (node === null) return undefined;
          const root = node.closest('[data-sidebar-chat]') || node.closest('[data-conversation-scroll]');
          if (root === null) return undefined;
          root.setAttribute('data-sd-child', sessionId);
          root.setAttribute('data-sd-history', collapsed ? 'collapsed' : 'expanded');
          return () => {
            root.removeAttribute('data-sd-child');
            root.removeAttribute('data-sd-history');
          };
        }, [collapsed, first, sessionId]);
        if (first === undefined || first <= 1) return null;
        const rules = [];
        const limit = Math.min(first - 1, 200);
        for (let turn = 1; turn <= limit; turn++) {
          rules.push(`[data-sd-child="${sessionId}"] [data-chat-turn="${turn}"]`);
        }
        const css = collapsed ? `${rules.join(',')} { display: none !important; }` : '';
        return h(React.Fragment, null,
          h(Styles),
          css === '' ? null : h('style', null, css),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'sd-history-button',
            title: collapsed ? tt('history.show') : tt('history.hide'),
            'aria-label': collapsed ? tt('history.show') : tt('history.hide'),
            'data-side-discussion-history': '',
            onClick: (event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleHistory(sessionId);
            },
          }, h(HistoryIcon, { size: 14 }),
          h('span', null, collapsed ? tt('history.short') : tt('history.hide.short'))));
      };
    }

    /** Plan B composer: Host-owned prompt/stop, no subagents/prompt path. */
    function createSideChatComposer(ctx, t) {
      const ReadOnly = createReadOnlyBadge(ctx, t);
      const History = createHistoryToggle(ctx, t);
      const Save = createSave(ctx, t);
      return function SideChatComposer({ sessionId, inputActions, useSession, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const draftKey = draftKeyFor(sessionId);
        const draftKeyRef = useRef(draftKey);
        const [hasContent, setHasContent] = useState(() => segmentsHaveContent(readDraftSegments(draftKey)));
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const [catalog, setCatalog] = useState(null);
        const [selection, setSelection] = useState(null);
        const [modelBusy, setModelBusy] = useState(false);
        const [attachments, setAttachments] = useState(() => attachmentStashes.get(draftKey) ?? []);
        const [fileBusy, setFileBusy] = useState(false);
        const [dragging, setDragging] = useState(false);
        const composerRef = useRef(null);
        const editorHostRef = useRef(null);
        const editorRef = useRef(null);
        const savedRangeRef = useRef(null);
        const composingRef = useRef(false);
        const ttRef = useRef(tt);
        const sendRef = useRef(null);
        const removeQuoteChipRef = useRef(null);
        const quoteInsertionRef = useRef(null);
        const fileInputRef = useRef(null);
        const addFilesRef = useRef(null);
        const attachmentsRef = useRef(attachments);
        const loadedDraftKeyRef = useRef(draftKey);
        const dragStateRef = useRef({ busy: false, fileBusy: false, enabled: true });
        const running = useSession((state) => state.running);
        const notice = useSyncExternalStore(
          subscribeHandoffNotice,
          () => getHandoffNotice(sessionId),
          () => getHandoffNotice(sessionId),
        );
        ttRef.current = tt;
        draftKeyRef.current = draftKey;
        useEffect(() => {
          if (parentId === undefined) return undefined;
          let cancelled = false;
          callApi('models', { childSessionId: sessionId, parentSessionId: parentId })
            .then((data) => {
              if (cancelled) return;
              setCatalog(data.catalog ?? null);
              setSelection(data.selection ?? null);
            })
            .catch((cause) => {
              console.warn('[side-discussion] could not read the side chat model catalog:', cause);
            });
          return () => { cancelled = true; };
        }, [sessionId, parentId]);
        useEffect(() => {
          // The slot may reuse one component instance for another child.
          // A remount goes through the useState initializers instead.
          if (loadedDraftKeyRef.current === draftKey) return;
          loadedDraftKeyRef.current = draftKey;
          draftKeyRef.current = draftKey;
          const stashed = attachmentStashes.get(draftKey) ?? [];
          attachmentsRef.current = stashed;
          setAttachments(stashed);
          const editor = editorRef.current;
          if (editor === null) return;
          const segments = readDraftSegments(draftKey);
          renderComposerSegments(editor, segments, ttRef.current('composer.removeQuote'), (chip) => {
            removeQuoteChipRef.current?.(chip);
          });
          setHasContent(segmentsHaveContent(segments));
        }, [draftKey]);
        useEffect(() => {
          const host = editorHostRef.current;
          if (host === null) return undefined;
          const editor = document.createElement('div');
          editor.className = 'sd-sidechat-input';
          editor.setAttribute('contenteditable', 'true');
          editor.setAttribute('role', 'textbox');
          editor.setAttribute('aria-multiline', 'true');
          editor.setAttribute('data-sd-editor', '');
          host.append(editor);
          editorRef.current = editor;
          const sync = () => {
            const segments = collectComposerSegments(editor);
            writeDraft(draftKeyRef.current, draftRecord(segments));
            setHasContent(segmentsHaveContent(segments));
          };
          const initial = readDraftSegments(draftKeyRef.current);
          renderComposerSegments(editor, initial, ttRef.current('composer.removeQuote'), (chip) => {
            removeQuoteChipRef.current?.(chip);
          });
          setHasContent(segmentsHaveContent(initial));
          const insertText = (value) => {
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!editor.contains(range.startContainer)) return;
            range.deleteContents();
            const node = document.createTextNode(value);
            range.insertNode(node);
            range.setStartAfter(node);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRangeRef.current = range.cloneRange();
          };
          const onInput = () => { sync(); };
          const onKeyDown = (event) => {
            if (event.isComposing || composingRef.current) return;
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              sendRef.current?.();
              return;
            }
            if (event.key === 'Enter' && event.shiftKey) {
              event.preventDefault();
              insertText('\n');
              sync();
              return;
            }
            if (event.key !== 'Backspace') return;
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!range.collapsed) return;
            let target = null;
            const node = range.startContainer;
            const holder = quoteChipOf(node);
            if (holder !== null) {
              event.preventDefault();
              removeQuoteChipRef.current?.(holder);
              return;
            }
            if (node.nodeType === 3) {
              if (range.startOffset === 0) target = node.previousSibling;
            } else if (range.startOffset > 0) {
              target = node.childNodes[range.startOffset - 1] ?? null;
            }
            if (target === null || target.nodeType !== 1 || !target.hasAttribute('data-sd-quote')) return;
            event.preventDefault();
            removeQuoteChipRef.current?.(target);
          };
          const onPaste = (event) => {
            const files = clipboardFiles(event);
            if (files.length > 0) {
              event.preventDefault();
              void addFilesRef.current?.(files, { origin: 'paste' });
              return;
            }
            const text = event.clipboardData?.getData('text/plain');
            if (typeof text !== 'string' || text === '') return;
            event.preventDefault();
            insertText(text.replace(/\r\n?/gu, '\n'));
            sync();
          };
          const onCompositionStart = () => { composingRef.current = true; };
          const onCompositionEnd = () => {
            composingRef.current = false;
            sync();
          };
          const onSelectionChange = () => {
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!editor.contains(range.startContainer)) return;
            // Never remember a caret that ended up inside a quote chip.
            if (quoteChipOf(range.startContainer) !== null) return;
            savedRangeRef.current = range.cloneRange();
          };
          editor.addEventListener('input', onInput);
          editor.addEventListener('keydown', onKeyDown);
          editor.addEventListener('paste', onPaste);
          editor.addEventListener('compositionstart', onCompositionStart);
          editor.addEventListener('compositionend', onCompositionEnd);
          document.addEventListener('selectionchange', onSelectionChange);
          return () => {
            editor.removeEventListener('input', onInput);
            editor.removeEventListener('keydown', onKeyDown);
            editor.removeEventListener('paste', onPaste);
            editor.removeEventListener('compositionstart', onCompositionStart);
            editor.removeEventListener('compositionend', onCompositionEnd);
            document.removeEventListener('selectionchange', onSelectionChange);
            editor.remove();
            editorRef.current = null;
            flushDrafts();
          };
        }, []);
        useEffect(() => {
          const editor = editorRef.current;
          if (editor !== null) editor.setAttribute('contenteditable', busy ? 'false' : 'true');
        }, [busy]);
        useEffect(() => () => { flushDrafts(); }, []);
        if (parentId === undefined || !customChats.has(sessionId)) return null;
        const modelOptions = [];
        if (catalog !== null && Array.isArray(catalog.groups)) {
          for (const group of catalog.groups) {
            const provider = group.id ?? group.provider;
            const models = Array.isArray(group.models) ? group.models : (Array.isArray(group.entries) ? group.entries : []);
            if (provider === undefined) continue;
            for (const model of models) {
              const id = model.id ?? model.model;
              if (id === undefined) continue;
              modelOptions.push({
                value: `${provider}\u0000${id}`,
                label: `${group.name ?? provider} · ${model.name ?? id}`,
                provider,
                id,
                reasoning: model.reasoning,
              });
            }
          }
        }
        const currentModel = selection !== null && selection !== undefined
          ? `${selection.provider}\u0000${selection.model}`
          : (catalog !== null && catalog.default !== undefined ? `${catalog.default.provider}\u0000${catalog.default.model}` : '');
        const currentOption = modelOptions.find((option) => option.value === currentModel);
        const efforts = Array.isArray(currentOption?.reasoning?.efforts)
          ? currentOption.reasoning.efforts
          : [];
        const currentEffort = efforts.length === 0
          ? ''
          : (selection?.reasoningEffort
            ?? currentOption?.reasoning?.defaultEffort
            ?? efforts[0]?.id
            ?? '');
        const chooseModel = async (value) => {
          const option = modelOptions.find((item) => item.value === value);
          const [provider, model] = value.split('\u0000');
          if (provider === undefined || model === undefined || modelBusy) return;
          const effort = option?.reasoning?.defaultEffort
            ?? option?.reasoning?.efforts?.[0]?.id;
          setModelBusy(true);
          setError('');
          try {
            await callApi('select-model', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              provider,
              model,
              ...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
            });
            setSelection({
              provider,
              model,
              ...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
            });
          } catch (cause) {
            console.warn('[side-discussion] could not switch the side chat model:', cause);
            setError(tt('composer.modelFailed'));
          } finally {
            setModelBusy(false);
          }
        };
        const chooseEffort = async (effort) => {
          if (modelBusy || efforts.length === 0) return;
          const [provider, model] = currentModel.split('\u0000');
          if (provider === undefined || model === undefined) return;
          setModelBusy(true);
          setError('');
          try {
            await callApi('select-model', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              provider,
              model,
              reasoningEffort: effort,
            });
            setSelection({ provider, model, reasoningEffort: effort });
          } catch (cause) {
            console.warn('[side-discussion] could not switch the side chat reasoning effort:', cause);
            setError(tt('composer.modelFailed'));
          } finally {
            setModelBusy(false);
          }
        };
        const syncDraftFromEditor = () => {
          const editor = editorRef.current;
          if (editor === null) return;
          const segments = collectComposerSegments(editor);
          writeDraft(draftKey, draftRecord(segments));
          setHasContent(segmentsHaveContent(segments));
        };
        const removeQuoteChip = (chip) => {
          const editor = editorRef.current;
          if (editor === null) return;
          const next = chip.nextSibling;
          chip.remove();
          const selection = document.getSelection();
          if (selection !== null) {
            const range = document.createRange();
            if (next !== null) {
              range.setStartBefore(next);
            } else {
              range.selectNodeContents(editor);
              range.collapse(false);
            }
            selection.removeAllRanges();
            selection.addRange(range);
            savedRangeRef.current = range.cloneRange();
          }
          editor.focus();
          syncDraftFromEditor();
        };
        removeQuoteChipRef.current = removeQuoteChip;
        const insertChipAtCaret = (text, summary) => {
          const editor = editorRef.current;
          if (editor === null) return;
          const chip = createQuoteChip(text, tt('composer.removeQuote'), removeQuoteChip, summary);
          const selection = document.getSelection();
          let range = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
          if (range === null || !editor.contains(range.startContainer)) {
            const saved = savedRangeRef.current;
            range = saved !== null && editor.contains(saved.startContainer) ? saved : null;
          }
          if (range !== null) {
            // A stale/odd selection must not land the next chip inside another
            // chip; place it right after the enclosing quote instead.
            const holder = quoteChipOf(range.startContainer);
            if (holder !== null && editor.contains(holder)) {
              range = document.createRange();
              range.setStartAfter(holder);
              range.collapse(true);
            }
          }
          if (range === null) {
            editor.append(chip);
            range = document.createRange();
            range.setStartAfter(chip);
            range.collapse(true);
          } else {
            range.deleteContents();
            range.insertNode(chip);
            range.setStartAfter(chip);
            range.collapse(true);
          }
          if (selection !== null) {
            selection.removeAllRanges();
            selection.addRange(range);
          }
          savedRangeRef.current = range.cloneRange();
          editor.focus();
        };
        /**
         * Route the host's selection quote action into this composer. The
         * host writes a Lexical quote node into its own draft, which a
         * takeover composer never mounts; here the selection becomes an
         * inline quote chip at the caret, and is serialized as `> ` lines on
         * send so the Host renders it natively.
         */
        const insertQuote = (quoted, summary) => {
          if (dragStateRef.current.busy || dragStateRef.current.fileBusy) return false;
          const normalized = String(quoted ?? '').replace(/\r\n?/gu, '\n').trim();
          if (normalized === '') return false;
          const editor = editorRef.current;
          if (editor === null) return false;
          const quotes = collectComposerSegments(editor).filter((segment) => segment.type === 'quote');
          if (quotes.length >= MAX_QUOTES) return false;
          const used = quotes.reduce((total, segment) => total + segment.text.length, 0);
          const room = MAX_QUOTE_TOTAL_CHARS - used;
          if (room <= 0) return false;
          const clipped = clipQuoteText(normalized, Math.min(MAX_QUOTE_CHARS, room));
          if (clipped === '') return false;
          insertChipAtCaret(clipped, normalizeQuoteSummary(summary));
          syncDraftFromEditor();
          return true;
        };
        const setAttachmentList = (next) => {
          // Update the ref synchronously: two addFiles calls in one tick must
          // see each other's files, not the last rendered array.
          attachmentsRef.current = next;
          attachmentStashes.delete(draftKey);
          if (next.length > 0) {
            if (attachmentStashes.size >= MAX_ATTACHMENT_STASHES) {
              const oldest = attachmentStashes.keys().next().value;
              if (oldest !== undefined) attachmentStashes.delete(oldest);
            }
            attachmentStashes.set(draftKey, next);
          }
          setAttachments(next);
        };
        const addFiles = async (fileList, options = {}) => {
          const files = [...(fileList || [])];
          if (files.length === 0) return false;
          if (fileBusy) return false;
          const plan = planAttachments(attachmentsRef.current, files);
          if (plan.accepted.length === 0) {
            const key = plan.rejected.tooMany > 0
              ? 'composer.attachmentTooMany'
              : plan.rejected.tooLarge > 0 ? 'composer.attachmentTooLarge' : 'composer.attachmentTotal';
            setError(tt(key));
            return false;
          }
          setFileBusy(true);
          setError('');
          try {
            const read = async (file) => {
              const bytes = new Uint8Array(await file.arrayBuffer());
              let binary = '';
              const step = 0x8000;
              for (let index = 0; index < bytes.length; index += step) {
                binary += String.fromCharCode(...bytes.subarray(index, index + step));
              }
              const type = typeof file.type === 'string' ? file.type : '';
              const pasted = options.origin === 'paste' && (type.startsWith('image/') || !file.name);
              const name = pasted ? pastedAttachmentName(file)
                : (safeAttachmentName(file.name) || pastedAttachmentName(file));
              return {
                kind: type.startsWith('image/') ? 'image' : 'file',
                name,
                mediaType: type || 'application/octet-stream',
                data: btoa(binary),
              };
            };
            const next = [];
            for (const file of plan.accepted) next.push(await read(file));
            setAttachmentList([...attachmentsRef.current, ...next]);
            return true;
          } catch (cause) {
            console.warn('[side-discussion] could not read the attachment:', cause);
            setError(tt('composer.attachFailed'));
            return false;
          } finally {
            setFileBusy(false);
          }
        };
        const send = async () => {
          const editor = editorRef.current;
          const segments = editor === null ? [] : collectComposerSegments(editor);
          const payload = serializeComposerSegments(segments);
          if ((!segmentsHaveContent(segments) && attachments.length === 0) || busy || fileBusy) return;
          setBusy(true);
          setError('');
          try {
            await callApi('prompt', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              text: payload,
              attachments,
            });
            if (editor !== null) {
              renderComposerSegments(editor, [], tt('composer.removeQuote'), (chip) => {
                removeQuoteChipRef.current?.(chip);
              });
            }
            writeDraft(draftKey, '');
            setHasContent(false);
            setAttachmentList([]);
          } catch (cause) {
            console.warn('[side-discussion] could not send the side chat prompt:', cause);
            setError(tt(cause && cause.code === 'legacy-thread' ? 'composer.legacy' : 'composer.failed'));
          } finally {
            setBusy(false);
          }
        };
        sendRef.current = send;
        const stop = async () => {
          try {
            await callApi('stop', { childSessionId: sessionId, parentSessionId: parentId });
          } catch (cause) {
            console.warn('[side-discussion] could not stop the side chat:', cause);
            setError(tt('composer.failed'));
          }
        };
        const dragFiles = (event) => {
          const types = event.dataTransfer?.types;
          return Array.isArray(types) || (types && typeof types.includes === 'function')
            ? [...types].includes('Files')
            : true;
        };
        useEffect(() => {
          addFilesRef.current = addFiles;
          attachmentsRef.current = attachments;
          quoteInsertionRef.current = insertQuote;
          dragStateRef.current = { busy, fileBusy, enabled: !busy && !fileBusy };
        });
        useEffect(() => {
          // The Host's selection quote button writes into the Host draft
          // editor, which a takeover composer never mounts. Swap the action
          // while this composer is mounted so the same button lands in the
          // textarea instead; the Host button then clears the selection as
          // it would for its own draft. Restored on unmount, and the patch
          // is per Session because each input shell owns its own actions.
          if (inputActions === undefined || inputActions === null || typeof inputActions.insertQuote !== 'function') return undefined;
          const original = inputActions.insertQuote;
          const patched = (quoted, summary) => quoteInsertionRef.current(quoted, summary);
          try {
            inputActions.insertQuote = patched;
          } catch (cause) {
            console.warn('[side-discussion] could not route the selection quote action:', cause);
            return undefined;
          }
          return () => {
            if (inputActions.insertQuote === patched) inputActions.insertQuote = original;
          };
        }, [inputActions]);
        useEffect(() => {
          const composer = composerRef.current;
          if (composer === null) return undefined;
          // Accept drops anywhere in this side chat's own pane, not just on
          // the small composer box. Capture on the pane root so the host's
          // own file-drag shield cannot swallow the event first; scoping to
          // [data-sidebar-chat] keeps other sidebar tabs out of it.
          const panel = composer.closest('[data-sidebar-chat]')
            ?? composer.closest('[data-sidebar-right-panel]')
            ?? composer;
          const onDragEnter = (event) => {
            if (!dragStateRef.current.enabled || !dragFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setDragging(true);
          };
          const onDragOver = (event) => {
            if (!dragStateRef.current.enabled || !dragFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
          };
          const onDragLeave = (event) => {
            // A related target still inside the panel means the pointer only
            // moved between children; a real exit ends the highlight.
            if (event.relatedTarget instanceof Node && panel.contains(event.relatedTarget)) return;
            setDragging(false);
          };
          const onDrop = (event) => {
            const files = event.dataTransfer?.files;
            setDragging(false);
            if (files === undefined || files === null || files.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            if (dragStateRef.current.enabled) void addFilesRef.current(files);
          };
          const onDragEnd = () => {
            setDragging(false);
          };
          panel.addEventListener('dragenter', onDragEnter, true);
          panel.addEventListener('dragover', onDragOver, true);
          panel.addEventListener('dragleave', onDragLeave, true);
          panel.addEventListener('drop', onDrop, true);
          panel.addEventListener('dragend', onDragEnd, true);
          return () => {
            panel.removeEventListener('dragenter', onDragEnter, true);
            panel.removeEventListener('dragover', onDragOver, true);
            panel.removeEventListener('dragleave', onDragLeave, true);
            panel.removeEventListener('drop', onDrop, true);
            panel.removeEventListener('dragend', onDragEnd, true);
          };
        }, []);
        return h('div', {
          ref: composerRef,
          className: 'sd-sidechat-composer',
          'data-side-discussion-composer': '',
          'data-sd-dragging': dragging ? '' : undefined,
        },
          h(Styles),
          notice === null ? null : h('div', {
            className: 'sd-handoff-notice',
            'data-sd-handoff-notice': '',
            role: 'status',
          },
          h('div', { className: 'sd-handoff-notice-text' },
            h('strong', null, notice.queued === true
              ? tt('forward.notice.queued')
              : tt('forward.notice.delivered')),
            h('span', null, tt('forward.notice.answerInMain'))),
          h('button', {
            type: 'button',
            className: 'sd-small-button',
            onClick: () => dismissHandoffNotice(sessionId),
          }, tt('forward.notice.dismiss'))),
          h('div', { className: 'sd-sidechat-input-row' },
            h('input', {
              ref: fileInputRef,
              type: 'file',
              multiple: true,
              style: { display: 'none' },
              onChange: (event) => {
                void addFiles(event.target.files);
                event.target.value = '';
              },
            }),
            h('button', {
              type: 'button',
              className: 'sd-sidechat-attach',
              title: tt('composer.attach'),
              'aria-label': tt('composer.attach'),
              disabled: busy || fileBusy,
              onClick: () => { if (fileInputRef.current !== null) fileInputRef.current.click(); },
            }, h('svg', {
              width: 15,
              height: 15,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': 'true',
            }, h('path', {
              d: 'M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l8.57-8.57a4 4 0 1 1 5.66 5.66l-8.58 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48',
            }))),
            h('div', { className: 'sd-sidechat-input-wrap' },
              h('div', { ref: editorHostRef, className: 'sd-sidechat-input-host' }),
              hasContent
                ? null
                : h('div', { className: 'sd-sidechat-placeholder', 'aria-hidden': 'true' }, tt('composer.placeholder'))),
            h('button', {
              type: 'button',
              className: 'sd-sidechat-send',
              disabled: busy || fileBusy || (!hasContent && attachments.length === 0),
              onClick: () => { void send(); },
            }, busy ? tt('composer.sending') : tt('composer.send'))),
          attachments.length === 0
            ? null
            : h('div', { className: 'sd-sidechat-attachments' },
              attachments.map((file, index) => h('span', {
                key: `${file.name}-${index}`,
                className: 'sd-sidechat-attachment',
                title: file.name,
              },
              h('span', { className: 'sd-sidechat-attachment-name' }, file.name),
              h('button', {
                type: 'button',
                className: 'sd-sidechat-attachment-remove',
                title: tt('composer.remove'),
                'aria-label': tt('composer.remove'),
                onClick: () => setAttachmentList(attachments.filter((_, item) => item !== index)),
              }, '×')))),
          dragging ? h('div', { className: 'sd-sidechat-drop-hint' }, tt('composer.dropHint')) : null,
          h('div', { className: 'sd-sidechat-tools' },
            h(ReadOnly, { sessionId, t: tt }),
            h(History, { sessionId, t: tt }),
            h(Save, { sessionId, t: tt }),
            running
              ? h('button', {
                type: 'button',
                className: 'sd-sidechat-stop',
                onClick: () => { void stop(); },
              }, tt('composer.stop'))
              : null,
            modelOptions.length === 0
              ? null
              : h('label', { className: 'sd-sidechat-model' },
                h('span', { className: 'sd-sidechat-model-label' }, tt('composer.model')),
                h('select', {
                  value: currentModel,
                  disabled: modelBusy,
                  onChange: (event) => { void chooseModel(event.target.value); },
                },
                modelOptions.map((option) => h('option', {
                  key: option.value,
                  value: option.value,
                }, option.label)))),
            efforts.length === 0
              ? null
              : h('label', { className: 'sd-sidechat-model' },
                h('span', { className: 'sd-sidechat-model-label' }, tt('composer.effort')),
                h('select', {
                  value: currentEffort,
                  disabled: modelBusy,
                  onChange: (event) => { void chooseEffort(event.target.value); },
                },
                efforts.map((effort) => h('option', {
                  key: effort.id,
                  value: effort.id,
                }, effort.name ?? effort.id)))),
            h('span', { className: 'sd-sidechat-note' }, tt('composer.note'))),
          error === '' ? null : h('p', { className: 'sd-sidechat-error', role: 'alert' }, error));
      };
    }

    /** Card above one durable handoff user message in the main session. */
    function createHandoffCard(ctx, t) {
      return function SideDiscussionHandoffCard({ matched, sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const source = matched && matched.source;
        const handoffId = source && typeof source.handoffId === 'string' ? source.handoffId : undefined;
        const handoffParent = source && typeof source.handoffParent === 'string' ? source.handoffParent : undefined;
        const intent = source && typeof source.handoffIntent === 'string' ? source.handoffIntent : 'inform';
        const summary = source && typeof source.handoffSummary === 'string' ? source.handoffSummary : '';
        const childId = source && typeof source.handoffChild === 'string' ? source.handoffChild : '';
        const [busy, setBusy] = useState(false);
        const [done, setDone] = useState(false);
        const [error, setError] = useState('');
        const [showRaw, setShowRaw] = useState(false);
        const [continueStep, setContinueStep] = useState('idle');
        const [continueText, setContinueText] = useState('');
        const [continueMainTask, setContinueMainTask] = useState('');
        const cardRef = useRef(null);
        const foreign = handoffId !== undefined && handoffParent !== sessionId;
        useEffect(() => {
          const node = cardRef.current;
          if (node === null) return undefined;
          let row = node.closest('[class*="userRow"]');
          if (row === null) {
            let candidate = node.parentElement;
            while (candidate !== null && candidate.querySelector('[data-message-bubble]') === null) {
              candidate = candidate.parentElement;
            }
            row = candidate;
          }
          if (row === null) return undefined;
          row.setAttribute('data-sd-handoff-row', '');
          if (foreign) {
            row.setAttribute('data-sd-handoff-foreign', '');
            row.removeAttribute('data-sd-handoff-expanded');
          } else {
            row.removeAttribute('data-sd-handoff-foreign');
            if (showRaw) row.setAttribute('data-sd-handoff-expanded', 'true');
            else row.removeAttribute('data-sd-handoff-expanded');
          }
          return () => {
            row.removeAttribute('data-sd-handoff-row');
            row.removeAttribute('data-sd-handoff-foreign');
            row.removeAttribute('data-sd-handoff-expanded');
          };
        }, [showRaw, foreign]);
        // A side chat inherits the parent transcript, including this handoff
        // source. Only the owning main session may render the interactive card;
        // in inherited history the whole handoff row is hidden, so neither the
        // buttons nor the raw handoff body masquerade as local user input.
        if (handoffId === undefined) return null;
        if (foreign) {
          return h(React.Fragment, null,
            h(Styles),
            h('span', {
              ref: cardRef,
              hidden: true,
              'data-side-discussion-handoff': 'foreign',
            }));
        }
        const canContinue = intent === 'inform' && !done;
        const startContinuePreview = async () => {
          if (busy || done || childId === '') return;
          setBusy(true);
          setError('');
          setContinueStep('previewing');
          try {
            // Preview through the same v2 renderer. An old Host fails here (it
            // does not know dryRun), so the card never sends the old
            // "act on it now" text.
            const result = await callApi('handoff', buildPreviewBody({
              childId,
              parentId: sessionId,
              intent: 'continue',
              payload: emptyHandoffPayload(),
              handoffRef: handoffId,
            }));
            if (!handoffPreviewAllowed(result)) {
              setContinueStep('idle');
              setError(tt('handoff.versionOutdated'));
              return;
            }
            setContinueText(result.text);
            setContinueMainTask(typeof result.mainTask === 'string' ? result.mainTask : '');
            setContinueStep('preview');
          } catch (cause) {
            console.warn('[side-discussion] could not preview the continue handoff:', cause);
            setContinueStep('idle');
            setError(cause && cause.code === 'confirmation-required'
              ? tt('handoff.versionOutdated')
              : tt('handoff.continueFailed'));
          } finally {
            setBusy(false);
          }
        };
        const sendContinue = async () => {
          if (busy || continueStep !== 'preview') return;
          setBusy(true);
          setError('');
          setContinueStep('sending');
          try {
            await callApi('handoff-continue', {
              handoffId,
              parentSessionId: sessionId,
              mainTask: continueMainTask,
              confirmed: true,
            });
            setDone(true);
            setContinueStep('idle');
          } catch (cause) {
            if (cause && cause.code === 'already-active') {
              // Another press already continued this handoff; the card is done
              // rather than failed, so no error banner and no second wake.
              setDone(true);
              setContinueStep('idle');
              return;
            }
            console.warn('[side-discussion] could not continue the handoff:', cause);
            setContinueStep('preview');
            setError(tt('handoff.continueFailed'));
          } finally {
            setBusy(false);
          }
        };
        const openSideChat = () => {
          if (childId === '') return;
          try {
            ctx.sidebarRight.openResource(
              childChatAddress(childId, (source && source.handoffParent) || sessionId),
              { preferNewPane: true },
            );
          } catch (cause) {
            console.warn('[side-discussion] could not open the side chat from its handoff:', cause);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('div', {
            ref: cardRef,
            className: 'sd-handoff-card',
            'data-side-discussion-handoff': '',
            'data-sd-handoff-card': '',
          },
          h('div', { className: 'sd-handoff-head' },
            h(SideDiscussionIcon, { size: 14 }),
            h('span', { className: 'sd-handoff-title' }, tt('handoff.from')),
            h('span', { className: `sd-handoff-badge sd-handoff-intent-${intent}` },
              tt(`handoff.intent.${intent}`))),
          h('p', { className: 'sd-handoff-summary' }, summary === '' ? tt('handoff.full') : summary),
          h('div', { className: 'sd-handoff-actions' },
            canContinue
              ? h('button', {
                type: 'button',
                className: 'sd-handoff-button',
                disabled: busy,
                onClick: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void startContinuePreview();
                },
              }, continueStep === 'previewing'
                ? tt('handoff.previewing')
                : (busy ? tt('handoff.continuing') : tt('handoff.continue')))
              : null,
            done ? h('span', { className: 'sd-handoff-done' }, tt('handoff.continued')) : null,
            childId === ''
              ? null
              : h('button', {
                type: 'button',
                className: 'sd-handoff-link',
                onClick: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  openSideChat();
                },
              }, h('span', { 'aria-hidden': 'true' }, '↗'), tt('handoff.open')),
            h('button', {
              type: 'button',
              className: 'sd-handoff-link',
              onClick: (event) => {
                event.preventDefault();
                event.stopPropagation();
                setShowRaw((value) => !value);
              },
            }, h('span', { 'aria-hidden': 'true' }, showRaw ? '▴' : '▾'),
            showRaw ? tt('handoff.hideBody') : tt('handoff.showBody'))),
          h('p', { className: 'sd-handoff-hint' },
            intent === 'inform'
              ? tt('handoff.informHint')
              : (intent === 'continue' ? tt('handoff.continueHint') : tt('handoff.answerInMain'))),
          (continueStep === 'preview' || continueStep === 'sending')
            ? h('div', { className: 'sd-handoff-preview' },
              h('p', { className: 'sd-handoff-preview-label' }, tt('handoff.continuePreview')),
              h('pre', { className: 'sd-handoff-preview-text' }, continueText),
              h('div', { className: 'sd-handoff-actions' },
                h('button', {
                  type: 'button',
                  className: 'sd-handoff-button',
                  disabled: continueStep === 'sending',
                  onClick: (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void sendContinue();
                  },
                }, continueStep === 'sending' ? tt('handoff.continueSending') : tt('handoff.continueSend')),
                h('button', {
                  type: 'button',
                  className: 'sd-handoff-link',
                  disabled: continueStep === 'sending',
                  onClick: (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setContinueStep('idle');
                    setError('');
                  },
                }, tt('handoff.continueCancel'))))
            : null,
          error === '' ? null : h('p', { className: 'sd-handoff-error', role: 'alert' }, error)));
      };
    }

    function SideDiscussionForwardAction({ sessionId, messageId, useChat, useSessions, t }) {
      const parentId = discussionParents.get(sessionId);
      const [turnNumber, setTurnNumber] = useState(undefined);
      const actionRef = useRef(null);
      const maxSeq = useChat((snapshot) => highestSeq(snapshot));
      useEffect(() => {
        if (!discussionParents.has(sessionId) || maxSeq <= 0) return;
        if (!snapshotBaselines.has(sessionId)) rememberBaseline(sessionId, maxSeq);
      }, [sessionId, maxSeq]);
      useEffect(() => {
        // The durable turn is on the surrounding chat row. It is the reliable
        // own/inherited boundary: the mount-time baseline can land after the
        // first own reply and would otherwise hide its forward action.
        const node = actionRef.current;
        const row = node === null ? null : node.closest('[data-chat-turn]');
        const turn = row === null ? NaN : Number(row.getAttribute('data-chat-turn'));
        if (Number.isFinite(turn)) setTurnNumber(turn);
      }, [sessionId, messageId]);
      const text = useChat((snapshot) => {
        if (parentId === undefined) return '';
        const node = findAssistantNode(snapshot, messageId);
        if (node === undefined) return '';
        const seq = Number(node.seq);
        const firstOwn = childFirstTurns.get(sessionId);
        const own = Number.isFinite(turnNumber) && Number.isFinite(firstOwn)
          ? turnNumber >= firstOwn
          : (Number.isFinite(seq) && seq > (snapshotBaselines.get(sessionId) ?? Infinity));
        if (!own) return '';
        return assistantTextOf(node);
      });
      const parentTitle = useSessions((state) => {
        if (parentId === undefined) return undefined;
        const row = state.byId[parentId];
        return row && row.displayTitle ? row.displayTitle : undefined;
      });
      const question = useChat((snapshot) => {
        if (parentId === undefined) return '';
        return questionBefore(snapshot, findAssistantNode(snapshot, messageId));
      });
      if (parentId === undefined) return null;
      if (text === '') {
        // A hidden marker lets the effect read the surrounding turn before the
        // forward button itself can be rendered (the turn decides own/inherited).
        return h('span', {
          ref: actionRef,
          hidden: true,
          'data-side-discussion-forward-pending': '',
        });
      }
      return h(React.Fragment, null,
        h(Styles),
        h('button', {
          type: 'button',
          ref: actionRef,
          className: 'sd-action',
          title: t('forward.action'),
          'aria-label': t('forward.action'),
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            openForward({ childId: sessionId, parentId, parentTitle: parentTitle || parentId, text, question, turn: turnNumber });
          },
          'data-side-discussion-forward': '',
        }, h(ForwardIcon, { size: 16 })));
    }

    /** One pending forward request; the dialog reads this store. */
    let forwardSnapshot = { request: null, version: 0 };
    let forwardSequence = 0;
    const forwardListeners = new Set();

    function emitForward() {
      forwardSnapshot = { request: forwardSnapshot.request, version: forwardSnapshot.version + 1 };
      for (const listener of forwardListeners) listener();
    }

    function openForward(request) {
      forwardSequence += 1;
      forwardSnapshot = {
        request: { ...request, key: forwardSequence },
        version: forwardSnapshot.version + 1,
      };
      for (const listener of forwardListeners) listener();
    }

    function closeForward() {
      if (forwardSnapshot.request === null) return;
      forwardSnapshot = { request: null, version: forwardSnapshot.version + 1 };
      for (const listener of forwardListeners) listener();
    }

    function subscribeForward(listener) {
      forwardListeners.add(listener);
      return () => { forwardListeners.delete(listener); };
    }

    function getForwardSnapshot() { return forwardSnapshot; }

    /** Empty v2 payload; keeps every field present so the draft key is stable. */
    function emptyHandoffPayload() {
      return { context: '', question: '', task: '', acceptance: [], constraints: '' };
    }

    /** Stable key of the fields that affect the model-facing text. */
    function handoffDraftKey(intent, payload, mainTask) {
      return JSON.stringify({
        intent,
        payload: {
          context: payload.context,
          question: payload.question,
          task: payload.task,
          acceptance: payload.acceptance,
          constraints: payload.constraints,
        },
        mainTask: intent === 'continue' ? mainTask : undefined,
      });
    }

    /**
     * Preview body whitelist. It must not carry `confirmed` or `content`: an
     * old Host would treat those as a real delivery instead of a preview.
     */
    function buildPreviewBody({ childId, parentId, intent, payload, mainTask, handoffRef }) {
      const body = {
        v: 2,
        dryRun: true,
        intent,
        payload,
        childSessionId: childId,
        parentSessionId: parentId,
      };
      if (intent === 'continue' && typeof mainTask === 'string') body.mainTask = mainTask;
      if (typeof handoffRef === 'string' && handoffRef !== '') body.handoffRef = handoffRef;
      return body;
    }

    /** Delivery body; no dryRun and no preview-only handoffRef. */
    function buildDeliveryBody({ childId, parentId, intent, payload, summary, mainTask }) {
      const body = {
        v: 2,
        intent,
        payload,
        childSessionId: childId,
        parentSessionId: parentId,
        confirmed: true,
      };
      if (intent === 'continue' && typeof mainTask === 'string') body.mainTask = mainTask;
      if (typeof summary === 'string' && summary.trim() !== '') body.summary = summary.trim();
      return body;
    }

    /** A preview response is usable only from a v2 Host that echoed dryRun. */
    function handoffPreviewAllowed(result) {
      return result !== null && typeof result === 'object'
        && result.v === 2 && result.dryRun === true && typeof result.text === 'string';
    }

    /** Local validation before one preview call. */
    function handoffLocalError(intent, payload) {
      if (intent === 'inform' && payload.context.trim() === '') return 'forward.error.informNeedsContext';
      if (intent === 'ask' && payload.question.trim() === '') return 'forward.error.askNeedsQuestion';
      if (intent === 'delegate' && payload.task.trim() === '') return 'forward.error.delegateNeedsTask';
      if (intent === 'delegate' && payload.acceptance.length === 0) return 'forward.error.delegateNeedsAcceptance';
      return '';
    }

    /** Send gate: local fields + confirmation; preview is never a gate. */
    function sendGateState({ localError, confirmed, locked, mainTaskBusy }) {
      if (locked === true) return { enabled: false, blockedReason: 'sending' };
      if (mainTaskBusy === true) return { enabled: false, blockedReason: 'main-task' };
      if (typeof localError === 'string' && localError !== '') return { enabled: false, blockedReason: 'local-error' };
      if (confirmed !== true) return { enabled: false, blockedReason: 'confirm' };
      return { enabled: true, blockedReason: '' };
    }

    const INFORM_IMPERATIVE_RE = /请|帮我|执行|运行|修改|删除|创建|安装|部署|提交|发送|修复|实现|加上|去掉|(?:^|\s)(?:run|execute|install|deploy|fix|delete|remove|create|modify|edit|send|commit|push|write)\b/iu;

    /** Non-blocking hint for an imperative body sent as Inform. */
    function informLooksImperative(text) {
      return typeof text === 'string' && INFORM_IMPERATIVE_RE.test(text);
    }

    /** Map one Host error code to a user-facing i18n key. */
    function handoffErrorKey(code) {
      if (code === 'ask-needs-question') return 'forward.error.askNeedsQuestion';
      if (code === 'delegate-needs-task') return 'forward.error.delegateNeedsTask';
      if (code === 'delegate-needs-acceptance') return 'forward.error.delegateNeedsAcceptance';
      if (code === 'inform-needs-context') return 'forward.error.informNeedsContext';
      if (code === 'handoff-too-large') return 'forward.error.tooLarge';
      if (code === 'bad-preview') return 'forward.error.badPreview';
      if (code === 'confirmation-required' || code === 'bad-request' || code === 'unsupported-version') return 'forward.hostOutdated';
      return 'forward.error.generic';
    }

    const MAX_TRANSCRIPT_CONTEXT = 200000

    /** Stable key for one transcript card. */
    function transcriptKey(turn, role) {
      return `${turn}:${role}`
    }

    /** Normalize every line terminator before the S3 line-start neutralizer runs. */
    function normalizeTranscriptText(text) {
      return String(text).replace(/\r\n?/g, '\n').replace(/[\u2028\u2029]/g, '\n')
    }

    /** Indent every content line so synthetic Turn/User/Assistant labels stay column 0. */
    function indentTranscriptText(text) {
      return normalizeTranscriptText(text).split('\n').map((line) => `  ${line}`).join('\n')
    }

    /**
     * Assemble selected transcript cards into the handoff payload context.
     * Labels use the global own index, never the absolute turn, and content is
     * indented; a truncated card appends an explicit marker.
     */
    function buildTranscriptContext(turns, selectedKeys) {
      const selected = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys ?? []);
      const blocks = [];
      const sorted = [...(Array.isArray(turns) ? turns : [])]
        .sort((left, right) => Number(left.index) - Number(right.index));
      for (const turn of sorted) {
        const pieces = [];
        for (const role of ['user', 'assistant']) {
          if (!selected.has(transcriptKey(turn.turn, role))) continue;
          const text = typeof turn[role] === 'string' ? turn[role].trim() : '';
          if (text === '') continue;
          const label = role === 'user' ? 'User:' : 'Assistant:';
          const truncated = turn[`${role}Truncated`] === true;
          pieces.push(`${label}\n${indentTranscriptText(text)}${truncated ? '\n  [truncated]' : ''}`);
        }
        if (pieces.length === 0) continue;
        blocks.push(`Turn ${turn.index}\n${pieces.join('\n\n')}`);
      }
      return blocks.join('\n\n');
    }

    /** Default selection: exact absolute turn; missing turn selects nothing. */
    function defaultTranscriptSelection(turns, requestedTurn) {
      const list = Array.isArray(turns) ? turns : [];
      if (Number.isFinite(requestedTurn)) {
        const match = list.find((turn) => Number(turn.turn) === Number(requestedTurn));
        if (match === undefined) return { selected: [], currentTurnMissing: true };
        return {
          selected: [transcriptKey(match.turn, 'user'), transcriptKey(match.turn, 'assistant')],
          currentTurnMissing: false,
        };
      }
      const last = list[list.length - 1];
      return {
        selected: last === undefined
          ? []
          : [transcriptKey(last.turn, 'user'), transcriptKey(last.turn, 'assistant')],
        currentTurnMissing: false,
      };
    }

    /** Replace/append one assembled transcript block with a bounded total. */
    function insertTranscriptContext(turns, selectedKeys, mode, existing) {
      const built = buildTranscriptContext(turns, selectedKeys);
      if (built === '') return { text: '', allowed: false, reason: 'empty' };
      const base = typeof existing === 'string' ? existing : '';
      const text = mode === 'append' && base.trim() !== '' ? `${base}\n\n${built}` : built;
      if (text.length > MAX_TRANSCRIPT_CONTEXT) return { text, allowed: false, reason: 'too-large' };
      return { text, allowed: true, reason: '' };
    }

    /** Fill the ask question only when the user has not edited it. */
    function applyTranscriptDefaults({ question, questionEdited }, turns, selectedKeys) {
      const selected = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys ?? []);
      const sorted = [...(Array.isArray(turns) ? turns : [])]
        .sort((left, right) => Number(left.index) - Number(right.index));
      let lastUser = '';
      for (const turn of sorted) {
        if (selected.has(transcriptKey(turn.turn, 'user')) && typeof turn.user === 'string' && turn.user.trim() !== '') {
          lastUser = turn.user.trim();
        }
      }
      const nextQuestion = questionEdited === true || lastUser === '' ? question : lastUser;
      return { question: nextQuestion };
    }

    /** Whether an in-flight transcript response still belongs to the current dialog. */
    function transcriptResponseApplies(requestKey, currentKey) {
      return requestKey === currentKey;
    }

    /** Selector availability; an open turn does not disable closed cards. */
    function selectorAvailability({ cutKnown, loading, error }) {
      if (loading === true) return { enabled: false, reason: 'loading' };
      if (typeof error === 'string' && error !== '') return { enabled: false, reason: 'error' };
      if (cutKnown === false) return { enabled: false, reason: 'cut-unknown' };
      return { enabled: true, reason: '' };
    }

    /** Map transcript failures to a user-facing message key. */
    function transcriptErrorKey(code) {
      if (code === 'not-found') return 'forward.hostOutdated';
      if (code === 'not-a-side-chat') return 'forward.selector.failed';
      return 'forward.selector.failed';
    }

    /** First meaningful summary line; transcript mode reads the last named block. */
    function firstSummaryLine(text, fromTranscript) {
      const lines = normalizeTranscriptText(typeof text === 'string' ? text : '').split('\n')
      const isTurn = (line) => /^Turn \d+$/.test(line.trim()) && line === line.trim()
      const isUser = (line) => line === 'User:'
      const isAssistant = (line) => line === 'Assistant:'
      const isLabel = (line) => isTurn(line) || isUser(line) || isAssistant(line)
      const contentAfter = (start) => {
        for (let at = start; at < lines.length; at += 1) {
          if (isLabel(lines[at])) return ''
          const candidate = lines[at].trim()
          if (candidate !== '') return candidate
        }
        return ''
      }
      if (fromTranscript === true) {
        let assistant = -1
        let user = -1
        for (let at = 0; at < lines.length; at += 1) {
          if (isAssistant(lines[at])) assistant = at
          if (isUser(lines[at])) user = at
        }
        if (assistant >= 0) {
          const block = contentAfter(assistant + 1)
          if (block !== '') return block
        }
        if (user >= 0) {
          const block = contentAfter(user + 1)
          if (block !== '') return block
        }
        for (let at = lines.length - 1; at >= 0; at -= 1) {
          const candidate = lines[at].trim()
          if (candidate !== '' && !isLabel(lines[at])) return candidate
        }
        return ''
      }
      for (const line of lines) {
        const candidate = line.trim()
        if (candidate === '' || line.startsWith('>') || isLabel(line)) continue
        if (candidate.startsWith('===') || candidate.startsWith('[Side-chat handoff')) continue
        return candidate
      }
      return ''
    }

    /** Category + first content line, with the delegate acceptance suffix preserved. */
    function summarizeHandoff(t, { intent, context, question, task, acceptance, mainTask, fromTranscript }) {
      const category = t(`forward.summary.${intent}`)
      const primary = intent === 'ask'
        ? question
        : intent === 'delegate'
          ? task
          : intent === 'continue'
            ? (typeof mainTask === 'string' && mainTask.trim() !== '' ? mainTask : context)
            : context
      const content = firstSummaryLine(primary, fromTranscript === true)
      const count = Array.isArray(acceptance)
        ? acceptance.filter((item) => typeof item === 'string' && item.trim() !== '').length
        : 0
      const suffix = intent === 'delegate' && count > 0
        ? t('forward.summaryAcceptance', { count })
        : ''
      if (content === '') return suffix === '' ? category : `${category}${suffix}`
      const prefix = `${category} · `
      const budget = Math.max(1, 160 - prefix.length - suffix.length)
      const clipped = content.length <= budget
        ? content
        : `${content.slice(0, Math.max(1, budget - 1))}…`
      const out = `${prefix}${clipped}${suffix}`
      return out.length <= 160 ? out : out.slice(0, 160)
    }

    /** Empty/whitespace summaries mean "use the auto summary". */
    function effectiveSummary(summary, autoSummary) {
      return typeof summary === 'string' && summary.trim() !== '' ? summary.trim() : autoSummary
    }

    /** What the summary input shows; an edited-empty field shows the auto value as placeholder. */
    function summaryFieldValue(summaryEdited, summary, autoSummary) {
      return {
        value: summaryEdited ? summary : autoSummary,
        placeholder: summaryEdited && summary.trim() === '' ? autoSummary : '',
      }
    }

    /** A stale/absent preview must be fetched, not merely toggled. */
    function previewToggleAction({ hasPreview, previewValid }) {
      return hasPreview === true && previewValid === true ? 'toggle' : 'preview'
    }

    const handoffNotices = new Map()
    const handoffNoticeListeners = new Set()
    function notifyHandoffNotices() {
      for (const listener of handoffNoticeListeners) listener()
    }
    function subscribeHandoffNotice(listener) {
      handoffNoticeListeners.add(listener)
      return () => { handoffNoticeListeners.delete(listener) }
    }
    function getHandoffNotice(childId) {
      return handoffNotices.get(childId) ?? null
    }
    function publishHandoffNotice(notice) {
      if (notice === null || typeof notice !== 'object' || typeof notice.childId !== 'string') return
      handoffNotices.delete(notice.childId)
      handoffNotices.set(notice.childId, { ...notice, at: Date.now() })
      while (handoffNotices.size > 20) {
        const oldest = handoffNotices.keys().next().value
        handoffNotices.delete(oldest)
      }
      notifyHandoffNotices()
    }
    function dismissHandoffNotice(childId) {
      if (!handoffNotices.delete(childId)) return
      notifyHandoffNotices()
    }
    function clearHandoffNotice(childId) {
      dismissHandoffNotice(childId)
    }

    /** Editable confirmation dialog for the explicitly requested forward. */
    function createForwardDialog(ctx, t) {
      function SideDiscussionForwardDialog() {
        const snapshot = useSyncExternalStore(subscribeForward, getForwardSnapshot, getForwardSnapshot);
        const request = snapshot.request;
        const requestKey = request === null ? 0 : request.key;
        const [intent, setIntent] = useState('inform');
        const [context, setContext] = useState('');
        const [question, setQuestion] = useState('');
        const [task, setTask] = useState('');
        const [acceptance, setAcceptance] = useState(['']);
        const [constraints, setConstraints] = useState('');
        const [mainTask, setMainTask] = useState('');
        const [mainTaskNote, setMainTaskNote] = useState('');
        const [summary, setSummary] = useState('');
        const [preview, setPreview] = useState(null);
        const [confirmed, setConfirmed] = useState(false);
        const [status, setStatus] = useState('editing');
        const [error, setError] = useState('');
        const [sentNote, setSentNote] = useState('');
        const [transcript, setTranscript] = useState(null);
        const [transcriptMeta, setTranscriptMeta] = useState({ cutKnown: true, openTurn: false, truncated: false, omittedTurns: 0, truncatedFields: [] });
        const [transcriptLoading, setTranscriptLoading] = useState(false);
        const [transcriptError, setTranscriptError] = useState('');
        const [selectorOpen, setSelectorOpen] = useState(false);
        const [selectorError, setSelectorError] = useState('');
        const [selectedKeys, setSelectedKeys] = useState([]);
        const [insertMode, setInsertMode] = useState('replace');
        const [currentTurnMissing, setCurrentTurnMissing] = useState(false);
        const [questionEdited, setQuestionEdited] = useState(false);
        const [summaryEdited, setSummaryEdited] = useState(false);
        const [contextFromTranscript, setContextFromTranscript] = useState(false);
        const [previewOpen, setPreviewOpen] = useState(false);
        const [mainTaskBusy, setMainTaskBusy] = useState(false);
        const textareaRef = useRef(null);
        const cardRef = useRef(null);
        const previousFocus = useRef(null);
        const closeTimer = useRef(null);
        const mainTaskFetched = useRef(false);
        const sendingRef = useRef(false);
        const requestKeyRef = useRef(requestKey);
        requestKeyRef.current = requestKey;

        useEffect(() => {
          if (request === null) return undefined;
          const q = typeof request.question === 'string' ? request.question.trim() : '';
          const text = typeof request.text === 'string' ? request.text : '';
          setIntent(request.intent === 'continue' ? 'continue' : 'inform');
          setContext(q === '' ? text : `> ${q.replace(/\n/g, '\n> ')}\n\n${text}`);
          setQuestion(q);
          setTask('');
          setAcceptance(['']);
          setConstraints('');
          setMainTask('');
          setMainTaskNote('');
          setSummary('');
          setPreview(null);
          setConfirmed(false);
          setStatus('editing');
          setError('');
          setSentNote('');
          setTranscript(null);
          setTranscriptMeta({ cutKnown: true, openTurn: false, truncated: false, omittedTurns: 0, truncatedFields: [] });
          setTranscriptLoading(false);
          setTranscriptError('');
          setSelectorOpen(false);
          setSelectorError('');
          setSelectedKeys([]);
          setInsertMode('replace');
          setCurrentTurnMissing(false);
          setQuestionEdited(false);
          setSummaryEdited(false);
          setContextFromTranscript(false);
          setPreviewOpen(false);
          setMainTaskBusy(false);
          sendingRef.current = false;
          mainTaskFetched.current = false;
          previousFocus.current = document.activeElement;
          const timer = setTimeout(() => {
            if (textareaRef.current !== null) textareaRef.current.focus();
          }, 0);
          return () => {
            clearTimeout(timer);
            if (closeTimer.current !== null) {
              clearTimeout(closeTimer.current);
              closeTimer.current = null;
            }
            const previous = previousFocus.current;
            if (previous && typeof previous.focus === 'function') {
              try { previous.focus(); } catch { /* the old element may be gone */ }
            }
          };
          // A new request key is the only reason to reseed the fields.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [requestKey]);

        useEffect(() => {
          if (request === null) return undefined;
          const onKeyDown = (event) => {
            if (event.key !== 'Escape' || status === 'sending') return;
            event.preventDefault();
            event.stopPropagation();
            closeForward();
          };
          window.addEventListener('keydown', onKeyDown, true);
          return () => window.removeEventListener('keydown', onKeyDown, true);
        }, [requestKey, status]);

        useEffect(() => {
          if (request === null || intent !== 'continue' || mainTaskFetched.current) return undefined;
          mainTaskFetched.current = true;
          let cancelled = false;
          setMainTaskBusy(true);
          void (async () => {
            try {
              const result = await callApi('handoff', buildPreviewBody({
                childId: request.childId,
                parentId: request.parentId,
                intent: 'continue',
                payload: emptyHandoffPayload(),
              }));
              if (cancelled) return;
              if (!handoffPreviewAllowed(result)) {
                setMainTaskNote(t('forward.hostOutdated'));
                return;
              }
              if (typeof result.mainTask === 'string' && result.mainTask !== '') {
                setMainTask(result.mainTask);
                setMainTaskNote('');
              } else {
                setMainTask('');
                setMainTaskNote(t('forward.mainTaskUnavailable'));
              }
            } catch (cause) {
              if (cancelled) return;
              setMainTaskNote(cause && cause.code === 'parent-unavailable'
                ? t('forward.mainTaskUnavailable')
                : t('forward.hostOutdated'));
            } finally {
              if (!cancelled) setMainTaskBusy(false);
            }
          })();
          return () => {
            cancelled = true;
            setMainTaskBusy(false);
          };
          // Fetch the default once per dialog request; the button can refresh it.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [intent, requestKey]);

        if (request === null) return null;

        const tt = t;
        const payload = {
          context,
          question,
          task,
          acceptance: acceptance.map((item) => item.trim()).filter((item) => item !== ''),
          constraints,
        };
        const draftKey = handoffDraftKey(intent, payload, mainTask);
        const previewValid = preview !== null && preview.key === draftKey;
        const sending = status === 'sending';
        const settled = status === 'queued' || status === 'delivered';
        const locked = sending || settled;
        const canSend = (() => {
          const localErrorKey = handoffLocalError(intent, payload);
          return sendGateState({ localError: localErrorKey, confirmed, locked, mainTaskBusy });
        })();
        const envelopeText = (() => {
          if (intent === 'ask') {
            const text = firstSummaryLine(question, false);
            return text === '' ? '' : tt('forward.envelope.ask', { text });
          }
          if (intent === 'delegate') {
            const text = firstSummaryLine(task, false);
            const count = acceptance.filter((item) => typeof item === 'string' && item.trim() !== '').length;
            return text === '' ? '' : tt('forward.envelope.delegate', { text, count });
          }
          return '';
        })();
        const sendBlockedKey = canSend.blockedReason === '' ? '' : `forward.blocked.${canSend.blockedReason === 'main-task' ? 'mainTask' : canSend.blockedReason}`;
        const autoSummary = summarizeHandoff(tt, {
          intent,
          context,
          question,
          task,
          acceptance,
          mainTask,
          fromTranscript: contextFromTranscript,
        });
        const summaryView = summaryFieldValue(summaryEdited, summary, autoSummary);
        const effectiveSummaryValue = effectiveSummary(summary, autoSummary);
        const previewAction = previewToggleAction({ hasPreview: preview !== null, previewValid });
        const selectedSet = new Set(selectedKeys);
        const availability = selectorAvailability({
          cutKnown: transcriptMeta.cutKnown,
          loading: transcriptLoading,
          error: transcriptError,
        });
        const insertCandidate = insertTranscriptContext(transcript ?? [], selectedSet, insertMode, context);
        const selectedChars = buildTranscriptContext(transcript ?? [], selectedSet).length;
        const selectedTurnCount = new Set([...selectedSet].map((key) => key.split(':')[0])).size;

        const fetchMainTask = async () => {
          if (sendingRef.current) return;
          setMainTaskBusy(true);
          try {
            const result = await callApi('handoff', buildPreviewBody({
              childId: request.childId,
              parentId: request.parentId,
              intent: 'continue',
              payload: emptyHandoffPayload(),
            }));
            if (sendingRef.current) return;
            if (!handoffPreviewAllowed(result)) {
              setMainTaskNote(tt('forward.hostOutdated'));
              return;
            }
            if (typeof result.mainTask === 'string' && result.mainTask !== '') {
              setMainTask(result.mainTask);
              setMainTaskNote('');
            } else {
              setMainTask('');
              setMainTaskNote(tt('forward.mainTaskUnavailable'));
            }
          } catch (cause) {
            if (sendingRef.current) return;
            setMainTaskNote(cause && cause.code === 'parent-unavailable'
              ? tt('forward.mainTaskUnavailable')
              : tt('forward.hostOutdated'));
          } finally {
            setMainTaskBusy(false);
          }
        };

        const dismiss = () => { if (!sending) closeForward(); };

        const toggleSelector = () => {
          if (locked) return;
          if (selectorOpen) {
            setSelectorOpen(false);
            return;
          }
          void openSelector();
        };

        const togglePreview = () => {
          if (locked) return;
          if (previewAction === 'preview') {
            void previewNow();
            return;
          }
          setPreviewOpen((open) => !open);
        };

        const previewNow = async () => {
          if (locked || sendingRef.current) return;
          const local = handoffLocalError(intent, payload);
          if (local !== '') {
            setError(tt(local));
            return;
          }
          setStatus('editing');
          setError('');
          try {
            const result = await callApi('handoff', buildPreviewBody({
              childId: request.childId,
              parentId: request.parentId,
              intent,
              payload,
              mainTask: intent === 'continue' ? mainTask : undefined,
            }));
            if (sendingRef.current) return;
            if (!handoffPreviewAllowed(result)) {
              setError(tt('forward.hostOutdated'));
              return;
            }
            setPreview({ key: draftKey, text: result.text });
            setPreviewOpen(true);
            setStatus('validated');
          } catch (cause) {
            if (sendingRef.current) return;
            console.warn('[side-discussion] could not preview the handoff:', cause);
            const code = cause && typeof cause.code === 'string' ? cause.code : '';
            setError(tt(code === '' ? 'forward.previewFailed' : handoffErrorKey(code)));
          }
        };

        const send = async () => {
          if (sendingRef.current) return;
          if (!canSend.enabled) {
            const localKey = handoffLocalError(intent, payload);
            if (localKey !== '') setError(tt(localKey));
            else if (!confirmed) setError(tt('forward.confirmRequired'));
            else if (mainTaskBusy) setError(tt('forward.mainTaskLoading'));
            return;
          }
          sendingRef.current = true;
          setStatus('sending');
          setError('');
          try {
            const result = await callApi('handoff', buildDeliveryBody({
              childId: request.childId,
              parentId: request.parentId,
              intent,
              payload,
              summary: effectiveSummaryValue,
              mainTask: intent === 'continue' ? mainTask : undefined,
            }));
            setStatus(result.queued === true ? 'queued' : 'delivered');
            setSentNote(tt(result.queued === true ? 'forward.status.queued' : 'forward.status.delivered'));
            publishHandoffNotice({
              childId: request.childId,
              parentId: request.parentId,
              intent,
              queued: result.queued === true,
            });
            closeTimer.current = setTimeout(() => { closeForward(); }, 1200);
          } catch (cause) {
            console.warn('[side-discussion] could not deliver the handoff:', cause);
            const code = cause && typeof cause.code === 'string' ? cause.code : '';
            setStatus('editing');
            setError(tt(code === '' ? 'forward.error.generic' : handoffErrorKey(code)));
          } finally {
            sendingRef.current = false;
          }
        };

        const openSelector = async () => {
          if (transcriptLoading) return;
          setSelectorOpen(true);
          if (transcript !== null) return;
          const key = requestKeyRef.current;
          setTranscriptLoading(true);
          setTranscriptError('');
          try {
            const result = await callApi('transcript', {
              childSessionId: request.childId,
              parentSessionId: request.parentId,
            });
            if (!transcriptResponseApplies(key, requestKeyRef.current)) return;
            const turns = Array.isArray(result.turns) ? result.turns : [];
            setTranscript(turns);
            setTranscriptMeta({
              cutKnown: result.cutKnown !== false,
              openTurn: result.openTurn === true,
              truncated: result.truncated === true,
              omittedTurns: Number.isSafeInteger(result.omittedTurns) ? result.omittedTurns : 0,
              truncatedFields: Array.isArray(result.truncatedFields) ? result.truncatedFields : [],
            });
            const picked = defaultTranscriptSelection(turns, request.turn);
            setSelectedKeys(picked.selected);
            setCurrentTurnMissing(picked.currentTurnMissing);
          } catch (cause) {
            if (!transcriptResponseApplies(key, requestKeyRef.current)) return;
            const code = cause && typeof cause.code === 'string' ? cause.code : '';
            setTranscriptError(tt(transcriptErrorKey(code)));
          } finally {
            if (transcriptResponseApplies(key, requestKeyRef.current)) setTranscriptLoading(false);
          }
        };

        const toggleSelection = (key) => {
          setSelectedKeys((list) => (list.includes(key)
            ? list.filter((item) => item !== key)
            : [...list, key]));
          setSelectorError('');
        };

        const allKeys = () => {
          const keys = [];
          for (const turn of transcript ?? []) {
            for (const role of ['user', 'assistant']) {
              if (typeof turn[role] === 'string' && turn[role].trim() !== '') keys.push(transcriptKey(turn.turn, role));
            }
          }
          return keys;
        };

        const selectAll = () => { setSelectedKeys(allKeys()); setSelectorError(''); };
        const clearSelection = () => { setSelectedKeys([]); setSelectorError(''); };
        const assistantsOnly = () => {
          const keys = [];
          for (const turn of transcript ?? []) {
            if (typeof turn.assistant === 'string' && turn.assistant.trim() !== '') keys.push(transcriptKey(turn.turn, 'assistant'));
          }
          setSelectedKeys(keys);
          setSelectorError('');
        };

        const insertSelection = () => {
          const candidate = insertTranscriptContext(transcript ?? [], selectedKeys, insertMode, context);
          if (!candidate.allowed) {
            setSelectorError(candidate.reason === 'empty'
              ? tt('forward.selector.empty')
              : tt('forward.selector.limit'));
            return;
          }
          setContext(candidate.text);
          setContextFromTranscript(true);
          setPreview(null);
          setPreviewOpen(false);
          setStatus('editing');
          const defaults = applyTranscriptDefaults(
            { question, questionEdited },
            transcript ?? [],
            selectedKeys,
          );
          setQuestion(defaults.question);
          setSelectorOpen(false);
          setSelectorError('');
          setError('');
        };

        const keepFocusInside = (event) => {
          if (event.key !== 'Tab' || cardRef.current === null) return;
          const focusables = cardRef.current.querySelectorAll(
            'button:not([disabled]), textarea:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          );
          if (focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        };

        const updateAcceptance = (index, value) => {
          setAcceptance((list) => list.map((item, at) => (at === index ? value : item)));
        };

        const tabs = h(React.Fragment, null,
          h('div', { className: 'sd-tabs', role: 'tablist' },
            ['inform', 'delegate', 'ask', 'continue'].map((id) => h('button', {
              key: id,
              type: 'button',
              role: 'tab',
              'aria-selected': intent === id,
              className: `sd-tab${intent === id ? ' sd-tab-active' : ''}`,
              disabled: locked,
              onClick: () => {
                setIntent(id);
                setPreview(null);
                setError('');
              },
            },
            h('span', { className: 'sd-tab-dot', 'aria-hidden': 'true' }),
            t(`handoff.intent.${id}`)))),
          h('p', { className: 'sd-intent-desc' }, t(`handoff.intentDesc.${intent}`)));

        const contextLabel = intent === 'inform' ? t('forward.field.context') : t('forward.field.contextOptional');
        const contextField = h('div', { className: 'sd-field' },
          h('div', { className: 'sd-field-head' },
            h('span', { className: 'sd-field-label' }, contextLabel),
            h('div', { className: 'sd-field-head-actions' },
              h('span', { className: 'sd-hint' }, selectedTurnCount === 0
                ? ''
                : tt('forward.selector.selected', { count: selectedTurnCount, chars: selectedChars })),
              h('button', {
                type: 'button',
                className: 'sd-ghost-button',
                'data-sd-selector-toggle': '',
                disabled: locked,
                onClick: toggleSelector,
              }, transcriptLoading ? tt('forward.selector.loading') : tt('forward.selector.open')))),
          h('textarea', {
            className: 'sd-textarea sd-textarea-short',
            ref: textareaRef,
            value: context,
            disabled: locked,
            'data-sd-context': '',
            onChange: (event) => { setContext(event.target.value); setContextFromTranscript(false); if (error !== '') setError(''); },
          }));

        const transcriptCards = (transcript ?? []).map((turn) => h('div', {
          key: `turn-${turn.turn}`,
          className: 'sd-transcript-turn',
          'data-sd-transcript-turn': String(turn.turn),
        },
        h('div', { className: 'sd-transcript-turn-label' },
          tt('forward.selector.turnLabel', { n: turn.index })),
        ['user', 'assistant'].map((role) => {
          const text = typeof turn[role] === 'string' ? turn[role].trim() : '';
          if (text === '') return null;
          const key = transcriptKey(turn.turn, role);
          const selected = selectedSet.has(key);
          const truncated = turn[`${role}Truncated`] === true;
          return h('label', {
            key,
            className: 'sd-transcript-card',
            'data-sd-transcript-card': '',
            'data-sd-transcript-turn': String(turn.turn),
            'data-sd-transcript-role': role,
            'data-sd-transcript-selected': selected ? 'true' : 'false',
          },
          h('input', {
            type: 'checkbox',
            checked: selected,
            onChange: () => toggleSelection(key),
          }),
          h('span', { className: 'sd-transcript-role' },
            role === 'user' ? tt('forward.selector.user') : tt('forward.selector.assistant')),
          truncated ? h('span', { className: 'sd-transcript-truncated' }, tt('forward.selector.truncatedField')) : null,
          h('pre', { className: 'sd-transcript-text' }, text));
        })));

        const transcriptBody = h(React.Fragment, null,
          currentTurnMissing ? h('p', { className: 'sd-hint' }, tt('forward.selector.currentTurnMissing')) : null,
          transcriptMeta.openTurn ? h('p', { className: 'sd-hint' }, tt('forward.selector.openTurn')) : null,
          transcriptMeta.truncated
            ? h('p', { className: 'sd-hint' }, tt('forward.selector.truncated', { count: transcriptMeta.omittedTurns }))
            : null,
          h('div', { className: 'sd-transcript-controls' },
            h('button', { type: 'button', className: 'sd-small-button', disabled: locked, onClick: selectAll }, tt('forward.selector.selectAll')),
            h('button', { type: 'button', className: 'sd-small-button', disabled: locked, onClick: clearSelection }, tt('forward.selector.clear')),
            h('button', { type: 'button', className: 'sd-small-button', disabled: locked, onClick: assistantsOnly }, tt('forward.selector.assistantsOnly'))),
          (transcript ?? []).length === 0
            ? h('p', { className: 'sd-hint' }, tt('forward.selector.empty'))
            : h('div', { className: 'sd-transcript-list' }, transcriptCards),
          h('p', { className: 'sd-hint' }, tt('forward.selector.backgroundOnly')),
          h('div', { className: 'sd-transcript-actions' },
            h('label', { className: 'sd-transcript-mode' },
              h('input', {
                type: 'radio',
                name: 'sd-transcript-mode',
                checked: insertMode === 'replace',
                onChange: () => setInsertMode('replace'),
              }),
              tt('forward.selector.replace')),
            h('label', { className: 'sd-transcript-mode' },
              h('input', {
                type: 'radio',
                name: 'sd-transcript-mode',
                checked: insertMode === 'append',
                onChange: () => setInsertMode('append'),
              }),
              tt('forward.selector.append')),
            h('button', {
              type: 'button',
              className: 'sd-button sd-button-primary',
              disabled: locked || !insertCandidate.allowed,
              onClick: insertSelection,
            }, tt('forward.selector.insert'))),
          selectorError === '' ? null : h('p', { className: 'sd-error' }, selectorError));

        const transcriptPanel = selectorOpen ? h('div', {
          className: 'sd-transcript-panel',
          'data-sd-transcript-panel': '',
        },
          h('div', { className: 'sd-preview-head' },
            h('span', { className: 'sd-field-label' }, tt('forward.selector.open')),
            h('button', {
              type: 'button',
              className: 'sd-small-button',
              'data-sd-selector-collapse': '',
              onClick: () => setSelectorOpen(false),
            }, tt('forward.selector.collapse'))),
          transcriptLoading ? h('p', { className: 'sd-hint' }, tt('forward.selector.loading')) : null,
          transcriptError !== '' ? h(React.Fragment, null,
            h('p', { className: 'sd-error' }, transcriptError),
            h('p', { className: 'sd-hint' }, tt('forward.selector.manual'))) : null,
          availability.reason === 'cut-unknown'
            ? h('p', { className: 'sd-hint' }, tt('forward.selector.cutUnknown'))
            : null,
          transcriptError === '' && availability.reason !== 'cut-unknown' && !transcriptLoading
            ? transcriptBody
            : null) : null;

        const mainTaskField = intent === 'continue' ? h('div', null,
          h('label', { className: 'sd-field' },
            h('span', { className: 'sd-field-label' }, t('forward.field.mainTask')),
            h('textarea', {
              className: 'sd-textarea sd-textarea-short',
              value: mainTask,
              disabled: locked,
              'data-sd-main-task': '',
              onChange: (event) => { setMainTask(event.target.value); if (error !== '') setError(''); },
            })),
          h('div', { className: 'sd-field-actions' },
            h('button', {
              type: 'button',
              className: 'sd-small-button',
              disabled: locked,
              onClick: () => { void fetchMainTask(); },
            }, t('forward.mainTaskFill'))),
          mainTaskNote === '' ? null : h('p', { className: 'sd-hint' }, mainTaskNote)) : null;

        const questionField = intent === 'ask' ? h('label', { className: 'sd-field' },
          h('span', { className: 'sd-field-label' }, t('forward.field.question')),
          h('textarea', {
            className: 'sd-textarea sd-textarea-short',
            value: question,
            disabled: locked,
            'data-sd-question': '',
            onChange: (event) => { setQuestion(event.target.value); setQuestionEdited(true); if (error !== '') setError(''); },
          })) : null;

        const delegateField = intent === 'delegate' ? h('div', null,
          h('label', { className: 'sd-field' },
            h('span', { className: 'sd-field-label' }, t('forward.field.task')),
            h('textarea', {
              className: 'sd-textarea sd-textarea-short',
              value: task,
              disabled: locked,
              'data-sd-task': '',
              onChange: (event) => { setTask(event.target.value); if (error !== '') setError(''); },
            })),
          h('div', { className: 'sd-field' },
            h('span', { className: 'sd-field-label' }, t('forward.field.acceptance')),
            acceptance.map((item, index) => h('div', { className: 'sd-acceptance-row', key: `acceptance-${index}` },
              h('input', {
                className: 'sd-input',
                type: 'text',
                value: item,
                placeholder: t('forward.field.acceptancePlaceholder'),
                disabled: locked,
                'data-sd-acceptance': '',
                onChange: (event) => { updateAcceptance(index, event.target.value); if (error !== '') setError(''); },
              }),
              h('button', {
                type: 'button',
                className: 'sd-small-button',
                disabled: locked || acceptance.length <= 1,
                onClick: () => setAcceptance((list) => list.filter((_value, at) => at !== index)),
              }, t('forward.removeAcceptance')))),
            h('button', {
              type: 'button',
              className: 'sd-small-button',
              disabled: locked,
              onClick: () => setAcceptance((list) => [...list, '']),
            }, t('forward.addAcceptance')),
            h('p', { className: 'sd-hint' }, t('forward.field.acceptanceHint')))) : null;

        const constraintsField = h('details', { className: 'sd-advanced' },
          h('summary', null,
            h('span', null, t('forward.field.constraints')),
            h('span', { className: 'sd-advanced-optional sd-optional-chip' }, t('forward.field.optional'))),
          h('textarea', {
            className: 'sd-textarea sd-textarea-short',
            value: constraints,
            disabled: locked,
            onChange: (event) => { setConstraints(event.target.value); if (error !== '') setError(''); },
          }),
          h('p', { className: 'sd-hint' }, t('forward.field.constraintsHint')));

        const summaryField = h('div', { className: 'sd-field' },
          h('div', { className: 'sd-summary-head' },
            h('span', { className: 'sd-field-label' }, t('forward.field.summary')),
            h('span', { className: 'sd-summary-hint', title: t('forward.summaryHintTitle') }, t('forward.summaryHint')),
            summaryEdited
              ? h('button', {
                type: 'button',
                className: 'sd-small-button',
                disabled: locked,
                onClick: () => { setSummary(''); setSummaryEdited(false); },
              }, t('forward.summaryAuto'))
              : null),
          h('input', {
            className: 'sd-input',
            type: 'text',
            value: summaryView.value,
            placeholder: summaryView.placeholder,
            maxLength: 160,
            disabled: locked,
            'data-sd-summary': '',
            onChange: (event) => { setSummary(event.target.value); setSummaryEdited(true); if (error !== '') setError(''); },
          }),
          h('p', { className: 'sd-summary-note' }, t('forward.summaryNote')));

        const imperativeHint = intent === 'inform' && informLooksImperative(context)
          ? h('p', { className: 'sd-hint' }, t('forward.informImperative'))
          : null;

        const previewPanel = preview === null || !previewOpen ? null : h('div', {
          className: 'sd-preview',
          'data-sd-preview-panel': '',
        },
        h('div', { className: 'sd-preview-head' },
          h('div', { className: 'sd-preview-label' }, t('forward.preview')),
          h('button', {
            type: 'button',
            className: 'sd-small-button',
            'data-sd-preview-collapse': '',
            onClick: () => setPreviewOpen(false),
          }, t('forward.collapse'))),
        h('pre', { className: 'sd-preview-text' }, preview.text),
        h('p', { className: 'sd-hint' }, t('forward.preview.cardSummary'), effectiveSummaryValue),
        h('p', { className: previewValid ? 'sd-preview-ok' : 'sd-hint' },
          previewValid ? t('forward.previewFresh') : t('forward.previewStale')));

        const previewSection = h('div', { className: 'sd-section' },
          h('div', { className: 'sd-preview-actions' },
            h('button', {
              type: 'button',
              className: 'sd-preview-secondary',
              'data-sd-preview-toggle': '',
              'aria-label': t('forward.preview'),
              disabled: locked,
              onClick: togglePreview,
            },
            h('span', null, t('forward.preview'))),
            h('p', { className: 'sd-hint sd-preview-hint' },
              previewValid ? t('forward.previewChecked') : t('forward.previewOptional'))),
          previewPanel);
        const dialogHead = h('div', { className: 'sd-dialog-head' },
          h('h2', { className: 'sd-dialog-title', id: 'sd-forward-dialog-title' }, t('forward.title')),
          h('p', { className: 'sd-dialog-desc' }, t('forward.description')),
          h('p', { className: 'sd-target', title: request.parentTitle }, t('forward.target', { title: request.parentTitle })));
        const dialogBody = h('div', { className: 'sd-dialog-body' },
          h('div', { className: 'sd-section' }, tabs),
          h('div', { className: 'sd-section' }, contextField, transcriptPanel),
          h('div', { className: 'sd-section' },
            h('div', { className: 'sd-handoff-fields' }, mainTaskField, questionField, delegateField)),
          h('div', { className: 'sd-section' }, constraintsField, summaryField),
          imperativeHint,
          previewSection,
          envelopeText === '' ? null : h('p', { className: 'sd-envelope' }, envelopeText),
          h('label', { className: 'sd-confirm' },
            h('input', {
              type: 'checkbox',
              checked: confirmed,
              disabled: locked,
              onChange: (event) => { setConfirmed(event.target.checked); if (error !== '') setError(''); },
            }),
            h('span', null, t(`forward.confirm.${intent}`))));
        const dialogFoot = h('div', { className: 'sd-dialog-foot' },
          error === '' ? null : h('p', { className: 'sd-error', role: 'alert' }, error),
          settled ? h('p', { className: 'sd-sent', role: 'status' },
            sentNote || t('forward.status.delivered'),
            intent === 'ask' || intent === 'delegate' ? h('span', { className: 'sd-send-note' }, t('forward.answerInMain')) : null) : null,
          h('div', { className: 'sd-dialog-actions' },
            h('button', {
              type: 'button',
              className: 'sd-button sd-button-ghost',
              disabled: sending,
              onClick: () => { if (settled) closeForward(); else dismiss(); },
            }, settled ? t('forward.close') : t('forward.cancel')),
            h('button', {
              type: 'button',
              className: 'sd-button sd-button-primary',
              'data-sd-send': '',
              disabled: !canSend.enabled,
              title: sendBlockedKey === '' ? undefined : tt(sendBlockedKey),
              onClick: () => { void send(); },
            }, sending ? t('forward.sending') : t('forward.send'))));
        return h('div', {
          className: 'sd-backdrop',
          onMouseDown: (event) => { if (event.target === event.currentTarget) dismiss(); },
        },
        h(Styles),
        h('div', {
          className: 'sd-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'sd-forward-dialog-title',
          ref: cardRef,
          onKeyDown: keepFocusInside,
        },
        dialogHead,
        dialogBody,
        dialogFoot));
      }
      return SideDiscussionForwardDialog;
    }

    loadChildren();

    return {
      inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'sidebarRight'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'side-discussion: dictionaries');
        const t = ctx.locale.bind(NS);
        void reconcileChildren(ctx);
        if (typeof ctx.sessions?.refresh === 'function') {
          // Startup storage maintenance may have removed closed side-chat logs
          // before this page connected; refresh once so the list has no ghost.
          void ctx.sessions.refresh().catch((error) => {
            console.warn('[side-discussion] could not refresh the session list:', error);
          });
        }
        ctx.effect(() => installPresence(ctx), 'side-discussion: presence');

        // Main-session entry on the composer's ambient row (usage/time pills).
        ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: ENTRY_ID,
          order: 2,
          locale: NS,
        }, createEntry(ctx, t))), 'side-discussion: composer dock entry');

        // Blank-session fallback on the composer's left row. 0.3's welcome
        // composer renders this row but not the dock list, so without this copy
        // a session with no reply yet has no side-chat entry at all.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: `${ENTRY_ID}-blank`,
          order: 27,
          locale: NS,
        }, createEntry(ctx, t, { blankOnly: true }))), 'side-discussion: blank-session entry');

        // Sub-session composer save control.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: SAVE_ID,
          order: 30,
          locale: NS,
        }, createSave(ctx, t))), 'side-discussion: save control');

        // Plan B composer takeover: Host-owned prompt/stop for custom threads.
        ctx.effect(() => ctx.slots.inject('conversation.composer', () => ctx.slots.register({
          name: 'conversation.composer',
          select: (owner) => (owner !== null && typeof owner === 'object'
            && typeof owner.sessionId === 'string'
            && customChats.has(owner.sessionId)
            ? { childId: owner.sessionId }
            : null),
        }, createSideChatComposer(ctx, t))), 'side-discussion: custom composer');

        // Read-only policy badge in the sub-session composer.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'side-discussion-readonly',
          order: 28,
          locale: NS,
        }, createReadOnlyBadge(ctx, t))), 'side-discussion: read-only badge');

        // Sub-session inherited-history fold toggle.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'side-discussion-history',
          order: 29,
          locale: NS,
        }, createHistoryToggle(ctx, t))), 'side-discussion: history toggle');

        // Entry on the latest assistant action row (above the composer, left
        // of the branch control). The dock entry remains only as the blank
        // session fallback.
        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: ENTRY_ID,
          order: 30,
          locale: NS,
        }, createEntry(ctx, t))), 'side-discussion: latest-reply entry');

        // Explicit forwarding from the sub-session back to the main session.
        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: ACTION_ID,
          order: 40,
          locale: NS,
        }, SideDiscussionForwardAction)), 'side-discussion: forward action');

        // Handoff card above one durable user message in the main session.
        ctx.effect(() => ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({
          name: 'conversation.chat.user.before',
          select: (owner) => (owner !== null && typeof owner === 'object'
            && owner.kind === 'user'
            && owner.source !== null && typeof owner.source === 'object'
            && typeof owner.source.handoffId === 'string'
            && (owner.source.handoffSource === HANDOFF_SOURCE_KIND
              || owner.source.kind === HANDOFF_SOURCE_KIND)
            ? { source: owner.source }
            : null),
        }, createHandoffCard(ctx, t))), 'side-discussion: handoff card');

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: OVERLAY_ID,
          order: 100,
          locale: NS,
        }, createForwardDialog(ctx, t))), 'side-discussion: forward dialog');

        // The launcher is a page tab; the tab type only needs the Sidebar registry.
        ctx.inject(['sidebarRightTabs'], (scope) => {
          ctx.effect(() => scope.sidebarRightTabs.register({
            id: ID,
            kind: KIND,
            keepMounted: false,
            title: () => t('tab.title'),
            guide: [{
              id: 'new',
              order: 60,
              title: () => t('guide.title'),
              description: () => t('guide.description'),
              icon: SideDiscussionIcon,
            }],
          }), 'side-discussion: tab type');

          ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: ID,
            locale: NS,
          }, createLauncher(ctx, t))), 'side-discussion: launcher body');

          // Read-only archive search. It is a separate page tab so it does not
          // interfere with an open side chat or the host subagent chat.
          ctx.effect(() => scope.sidebarRightTabs.register({
            id: ARCHIVE_ID,
            kind: ARCHIVE_KIND,
            keepMounted: false,
            title: () => t('archive.title'),
            guide: [{
              id: 'archive',
              order: 61,
              title: () => t('archive.guide.title'),
              description: () => t('archive.guide.description'),
              icon: SideDiscussionIcon,
            }],
          }), 'side-discussion: archive tab type');

          ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: ARCHIVE_ID,
            locale: NS,
          }, createArchivePage(ctx, t))), 'side-discussion: archive body');
        });

        // Retitle the shipped subagent-chat tab from the live session title.
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: HOST_CHAT_ID,
          locale: NS,
        }, createHostChatTitle(ctx, t))), 'side-discussion: host chat title');
      },
      __test: {
        mergeComposerSegments,
        segmentsHaveContent,
        serializeComposerSegments,
        formatQuoteBlock,
        clipQuoteText,
        normalizeQuoteSummary,
        quoteDisplayFor,
        planAttachments,
        clipboardFiles,
        safeAttachmentName,
        pastedAttachmentName,
        MAX_ATTACHMENT_FILES,
        MAX_ATTACHMENT_BYTES,
        emptyHandoffPayload,
        handoffDraftKey,
        buildPreviewBody,
        buildDeliveryBody,
        handoffPreviewAllowed,
        handoffLocalError,
        informLooksImperative,
        handoffErrorKey,
        buildTranscriptContext,
        defaultTranscriptSelection,
        insertTranscriptContext,
        applyTranscriptDefaults,
        transcriptResponseApplies,
        selectorAvailability,
        transcriptErrorKey,
        MAX_TRANSCRIPT_CONTEXT,
        firstSummaryLine,
        summarizeHandoff,
        effectiveSummary,
        summaryFieldValue,
        previewToggleAction,
        sendGateState,
        publishHandoffNotice,
        dismissHandoffNotice,
        clearHandoffNotice,
        getHandoffNotice,
        reconcileChildren,
        childIdOfTab,
        openSideChatIds,
        sourceTabFor,
        newBranchId,
        childRows,
        chatNodes,
        assistantTextOf,
        findAssistantNode,
        questionBefore,
        highestSeq,
        latestAssistantMessageId,
      },
    };
  },
});

/**
 * Host half of the side-discussion bundle.
 *
 * A side discussion is a managed, continuable sub-session:
 *  - a `side-discussion` subagent provider seeds the child with the parent's
 *    ENTIRE durable log (including the in-progress turn) and closes the open
 *    tail with `interrupted` synthetic events;
 *  - a small same-origin JSON route starts that activation from the first
 *    message and can save the sub-session as a normal top-level session.
 *
 * The browser half only draws the launcher and a few entry points; the shipped
 * subagent chat tab renders the conversation and routes follow-ups through the
 * normal `subagents/prompt` path.
 */
import { randomUUID } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Services the provider and routes need before activating. */
export const inject = ['subagents', 'webServer', 'connection', 'agents', 'sessions', 'tools']

/** Model-visible wording of the synthetic results closing the frozen turn. */
const CLOSER_TEXT = {
  started: 'The history inherited by this side discussion records this tool call starting, but does not include its result. The main session may have completed it after the snapshot point. Decide whether to retry from the tool semantics: retry only if the operation is read-only or idempotent; if it may have side effects, first verify external state or ask the user. Do not retry blindly.',
  notStarted: 'The history inherited by this side discussion has no record of this tool call starting. The main session may have executed it after the snapshot point. Decide whether to retry from the tool semantics: retry only if the operation is read-only or idempotent; if it may have side effects, first verify external state or ask the user. Do not retry blindly.',
}

const TOOL_NOT_STARTED = 'TOOL_NOT_STARTED'
const TOOL_OUTCOME_UNKNOWN = 'TOOL_OUTCOME_UNKNOWN'

/**
 * Synthetic events that balance an open tail turn for a fork seed. Mirrors the
 * harness fork repair: unmatched tool calls get conservative error results,
 * then an open step and turn close with `interrupted`.
 * @param events - parent events, contiguous from seq 0.
 * @returns synthetic closer events, empty when the log is already balanced.
 */
function openTurnClosers(events) {
  let openTurn = null
  let openStep = null
  const pending = new Map()
  let last
  for (const event of events) {
    last = event
    switch (event.type) {
      case 'turn/start':
        openTurn = event.data.turn
        openStep = null
        pending.clear()
        break
      case 'turn/end':
        openTurn = null
        openStep = null
        pending.clear()
        break
      case 'step/start':
        openStep = event.data.step
        break
      case 'step/end':
        openStep = null
        pending.clear()
        break
      case 'assistant/message': {
        const content = event.data.message && event.data.message.content
        if (Array.isArray(content)) {
          for (const block of content) {
            if (block && block.type === 'tool-call') {
              pending.set(block.id, { turn: event.data.turn, step: event.data.step })
            }
          }
        }
        break
      }
      case 'tool/call': {
        const entry = pending.get(event.data.callId)
        if (entry !== undefined) entry.callSeq = event.seq
        break
      }
      case 'tool/result': {
        const source = event.data.message && event.data.message.source
        const callId = source && source.callId
        const entry = pending.get(callId)
        if (entry !== undefined && event.surfaceOp === 'append'
          && entry.turn === event.data.turn && entry.step === event.data.step) {
          pending.delete(callId)
        }
        break
      }
      default:
        break
    }
  }
  if (openTurn === null || last === undefined) return []
  let seq = last.seq + 1
  const time = last.time
  const closers = []
  for (const [callId, entry] of pending) {
    const started = entry.callSeq !== undefined
    closers.push({
      type: 'tool/result',
      seq: seq++,
      time,
      data: {
        turn: entry.turn,
        step: entry.step,
        message: {
          id: `interrupted-tool-result-${callId}-${seq}`,
          role: 'tool',
          toolCallId: callId,
          isError: true,
          source: { kind: 'tool', callId },
          content: [{ type: 'text', text: started ? CLOSER_TEXT.started : CLOSER_TEXT.notStarted }],
        },
        error: started
          ? { name: 'ToolOutcomeUnknownError', code: TOOL_OUTCOME_UNKNOWN }
          : { name: 'ToolNotStartedError', code: TOOL_NOT_STARTED },
      },
      surfaceOp: 'append',
      ...(started ? { sourceEventSeqs: [entry.callSeq] } : {}),
    })
  }
  if (openStep !== null) closers.push({ type: 'step/end', seq: seq++, time, data: { turn: openTurn, step: openStep } })
  closers.push({ type: 'turn/end', seq: seq++, time, data: { turn: openTurn, reason: { kind: 'interrupted' } } })
  return closers
}

/**
 * A balanced seed carrying the parent's complete durable history, including
 * the in-progress turn frozen as interrupted.
 * @param events - parent session events, contiguous from seq 0.
 * @returns the seed, or undefined for an empty parent.
 */
function buildSeed(events) {
  if (!Array.isArray(events) || events.length === 0) return undefined
  return [...events, ...openTurnClosers(events)]
}

/**
 * True once the child itself has a message. The inherited parent history that
 * seeds every side chat also contains user/assistant messages, so only events
 * after the last `session/end-seed` marker belong to the child.
 */
function hasConversation(events) {
  if (!Array.isArray(events)) return false
  let markerSeq = -1
  for (const event of events) {
    if (event !== null && event.type === 'session/end-seed' && event.data?.inherited === true) markerSeq = event.seq
  }
  return events.some((event) =>
    event !== null && event.seq > markerSeq &&
    (event.type === 'user/message' || event.type === 'assistant/message'))
}

/** Model-facing seed provider registered on the subagent service. */
class SideDiscussionProvider {
  name = 'side-discussion'
  capabilities = { agentOptions: false, agentPreset: false, outputSchema: false, depthLimit: false }
  inheritsParentContext = true

  /**
   * @param request - the manager's creation request carrying the live parent.
   * @returns the full-history seed, or no seed for an empty parent.
   */
  async prepareContinuable(request) {
    const events = request.parent.session.snapshotEvents()
    const seed = buildSeed(events)
    return seed === undefined ? {} : { seed }
  }
}

/** A simple HTTP error with a status and stable code. */
class RouteError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Read and parse a bounded JSON request body. */
function readJson(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new RouteError(413, 'too-large', 'request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new RouteError(400, 'bad-json', 'request body is not valid JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Send one JSON response. */
function writeJson(res, status, value) {
  const body = JSON.stringify(value)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

/** Require one non-empty string field. */
function stringField(body, name) {
  const value = body && body[name]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RouteError(400, 'bad-request', `"${name}" must be a non-empty string`)
  }
  return value.trim()
}

/** Durable source kind and intent vocabulary for a confirmed handoff. */
const HANDOFF_SOURCE_KIND = 'plugin:dsh-side-discussion'
const HANDOFF_INTENTS = new Set(['inform', 'continue', 'delegate', 'ask'])

/**
 * Retries for a queued handoff append that the Host refused. The first attempt
 * already runs outside the Host's publication window, so a retry only covers a
 * transient failure; a persistent one is audited instead of retried forever.
 */
const HANDOFF_APPEND_RETRIES = 3
const HANDOFF_APPEND_RETRY_MS = 60

/**
 * How long a continue stays "already active" while its follow-up is still
 * queued in the Host inbox. The landing `user/message` normally clears it; this
 * bound only covers a follow-up that never lands (for example a closed session).
 */
const PENDING_CONTINUE_TTL_MS = 10 * 60 * 1000

/**
 * Tools a side chat may use. The Host guard denies every other tool for a
 * side-chat child, so the default is conversation/read-only even when the
 * inherited preset exposes write-capable tools.
 */
const READ_ONLY_TOOLS = new Set([
  'read',
  'grep',
  'glob',
  'web_search',
  'web_fetch',
  'read_image',
  'session_search',
  'session_trace',
  'session_event_read',
  'session_event_search',
  'session_event_trace',
  'skill',
  'ask_user_question',
  'list_agents',
  'list_subagent_models',
  'job_list',
  'job_output',
  'load_workspace_dependencies',
  'get_goal',
  'cordis_inspect_list',
  'cordis_inspect_query',
  'cordis_inspect_self',
  // Answer-surface tools: validating a GenUI spec and rendering it into the
  // current side chat are conversation output, not a workspace mutation.
  'validate_dsh_ui',
  'render_ui',
])

const READ_ONLY_REASON = 'The side chat is read-only by Host policy: editing, writing files, running commands/terminals, spawning agents or workflows, changing schedules/tasks/goals, and sending messages to other sessions are disabled. Answer the question or propose a plan/diff. The user can save this thread as a top-level session to edit, or ask the main session.'

/** Append one handoff audit record; never affects the request outcome. */
function auditHandoff(entry) {
  try {
    appendFileSync(join(tmpdir(), 'dsh-side-discussion-handoff.log'), `${JSON.stringify(entry)}\n`)
  } catch {
    // Audit must never break the feature.
  }
}

/** Diagnostic for a denied tool; used to catch allowlist mismatches. */
function auditGuardDenial(label, execution) {
  try {
    appendFileSync(join(tmpdir(), 'dsh-side-discussion-guard.log'), `${JSON.stringify({
      time: new Date().toISOString(),
      label,
      name: execution?.name,
      agent: execution?.agent?.session?.id,
    })}\n`)
  } catch {
    // Diagnostics must never break the feature.
  }
}

/** Bound the one-line summary shown in the main-session card. */
function handoffSummary(value, content) {
  const candidate = typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : content.replace(/^>\s?.*$/gm, '').trim()
  const line = candidate.split('\n').find((part) => part.trim() !== '') ?? ''
  return line.length <= 160 ? line : `${line.slice(0, 159)}…`
}

/** One immutable user message carrying the plugin-owned handoff source. */
function handoffMessage({ handoffId, handoffRef, intent, summary, childSessionId, parentSessionId, content }) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: handoffText({ handoffId, intent, summary, childSessionId, content }) }],
    source: {
      // Chat only offers the user-message decoration slot to user/steering
      // nodes. Keeping this a user source is what lets the handoff CARD render;
      // the plugin marker + handoff fields preserve provenance.
      kind: 'user',
      handoffSource: HANDOFF_SOURCE_KIND,
      handoffId,
      ...(typeof handoffRef === 'string' && handoffRef !== '' ? { handoffRef } : {}),
      handoffIntent: intent,
      handoffSummary: summary,
      handoffChild: childSessionId,
      handoffParent: parentSessionId,
      handoffConfirmedBy: 'user',
      handoffRequiresReply: intent !== 'inform',
    },
  }
}

/** Model-facing text for one handoff message. */
function handoffText({ handoffId, intent, summary, childSessionId, content }) {
  return [
    `[Side-chat handoff ${handoffId}]`,
    `Intent: ${intent}`,
    `Source: side chat ${childSessionId}`,
    `Summary: ${summary}`,
    '',
    content.trim(),
    '',
    intent === 'inform'
      ? 'This is an informational handoff confirmed by the user. Do not start a new turn because of it; use it as context.'
      : 'This handoff was confirmed by the user and asks you to act on it.',
  ].join('\n')
}

/** Whether the live parent currently has an open turn. */
function agentIsRunning(agent) {
  let open = false
  for (const event of agent.session.snapshotEvents()) {
    if (event.type === 'turn/start') open = true
    else if (event.type === 'turn/end') open = false
  }
  return open
}

/** Resolve a live or cold-resumable main-session agent. */
async function resolveParentAgent(ctx, parentSessionId) {
  const live = ctx.get('agents')?.get?.(parentSessionId)
  if (live !== undefined) return live
  const controller = ctx.get('sessionController')
  try {
    const resolved = await controller?.resolveAgent?.(parentSessionId)
    return resolved?.agent
  } catch {
    return undefined
  }
}


/**
 * Mount the provider and the JSON route.
 * @param ctx - Host context carrying the required services.
 */
export function apply(ctx) {
  const controllers = new Map()
  const childSnapshots = new Map()
  const childListeners = new Map()
  const pendingHandoffDisposers = new Set()
  const pendingContinues = new Map()
  let unloaded = false
  const readOnlyChildren = new Set()
  const childHandles = new Map()
  const childRestrictions = new Map()
  const editableChildren = new Set()
  ctx.effect(() => () => {
    unloaded = true
    for (const controller of controllers.values()) controller.abort()
    controllers.clear()
    for (const dispose of childListeners.values()) dispose()
    childListeners.clear()
    for (const dispose of pendingHandoffDisposers) dispose()
    pendingHandoffDisposers.clear()
    for (const entry of pendingContinues.values()) entry.dispose()
    pendingContinues.clear()
    for (const handle of childHandles.values()) {
      void Promise.resolve(handle.dispose()).catch(() => undefined)
    }
    childHandles.clear()
  }, 'side-discussion: activation cancellations')
  ctx.effect(() => {
    const provider = new SideDiscussionProvider()
    return ctx.subagents.registerProvider(provider)
  }, 'side-discussion: subagent provider')

  /**
   * Whether one live agent is a side-chat child. A saved top-level session can
   * contain a side-chat descriptor in its seed, so the header's subagent
   * origin/parent is checked before the descriptor.
   */
  function isSideChatAgent(agent) {
    const session = agent === undefined ? undefined : agent.session
    const header = session === undefined ? undefined : session.header
    if (header === undefined || header.origin !== 'subagent' || typeof header.parentSession !== 'string') return false
    if (readOnlyChildren.has(session.id)) return true
    try {
      const found = session.snapshotEvents().some((event) =>
        event.type === 'subagent/descriptor'
        && event.data !== undefined
        && event.data.provider === 'side-discussion')
      if (found) readOnlyChildren.add(session.id)
      return found
    } catch {
      return false
    }
  }

  /** Whether a session header names a child of the given parent. */
  function parentMatches(header, parentSessionId) {
    if (typeof parentSessionId !== 'string' || parentSessionId === '') return true
    return header !== undefined && header !== null && header.parentSession === parentSessionId
  }

  /** Whether one event log carries this plugin's own side-chat descriptor. */
  function hasSideChatDescriptor(events) {
    return Array.isArray(events) && events.some((event) => event !== null
      && event.type === 'subagent/descriptor'
      && event.data !== undefined
      && event.data.provider === 'side-discussion')
  }

  /**
   * Route ownership gate: a request may only touch this plugin's side chat of
   * the parent it names. Without it any same-origin caller could pass a main
   * session id to `prompt`/`stop`/`set-editable`/`save` and drive, cancel,
   * restrict, or clone a session it does not own.
   */
  function requireSideChat(header, events, parentSessionId) {
    const isChild = header !== undefined && header !== null
      && header.origin === 'subagent'
      && typeof header.parentSession === 'string'
    if (!isChild || !parentMatches(header, parentSessionId) || !hasSideChatDescriptor(events)) {
      throw new RouteError(403, 'not-a-side-chat', 'the target session is not a side discussion of that parent')
    }
  }

  /** Hide write tools from a scoped tools service and add a guard. */
  function applyReadOnlyTools(tools, label, childId, scope) {
    if (tools === undefined) return undefined
    // Resolve the child's OWN visible view. An unscoped tools.get() only sees
    // the global view and can miss the child's scoped read tools, which used to
    // let restrict({ allow: [] }) hide `read` itself.
    let definitions = []
    try {
      if (scope !== undefined && typeof tools.definitions === 'function') definitions = tools.definitions(scope)
    } catch {
      definitions = []
    }
    const available = definitions
      .map((definition) => definition?.name)
      .filter((name) => typeof name === 'string' && READ_ONLY_TOOLS.has(name))
    const disposers = []
    if (available.length > 0) {
      try {
        disposers.push(tools.restrict({ allow: available }))
      } catch (error) {
        ctx.logger?.warn?.(`side-discussion: could not restrict ${label} tools: ${String(error)}`)
      }
    } else {
      // Never materialize an empty allow mask: the guard below still enforces
      // the boundary, and read/search tools stay reachable.
      ctx.logger?.warn?.(`side-discussion: ${label} tools were not visible to restrict(); relying on guard`)
    }
    try {
      disposers.push(tools.guard((execution) => {
        if (READ_ONLY_TOOLS.has(execution.name)) return undefined
        auditGuardDenial(`scoped:${label}`, execution)
        return { reason: READ_ONLY_REASON }
      }))
    } catch (error) {
      ctx.logger?.warn?.(`side-discussion: could not install ${label} tool guard: ${String(error)}`)
    }
    const dispose = () => {
      for (const disposer of disposers.splice(0)) {
        try { disposer() } catch { /* best effort */ }
      }
    }
    if (typeof childId === 'string' && childRestrictions !== undefined) {
      childRestrictions.set(childId, dispose)
    }
    return dispose
  }

  /** Hide write tools from a freshly created or resumed child. */
  function applyChildReadOnly(agent) {
    if (agent === undefined || editableChildren.has(agent.id)) return
    const previous = childRestrictions.get(agent.id)
    if (previous !== undefined) {
      try { previous() } catch { /* stale resolver */ }
      childRestrictions.delete(agent.id)
    }
    applyReadOnlyTools(agent.ctx?.tools, 'child', agent.id, agent)
  }

  // Hard Host-level read-only boundary, including a cold-resumed child whose
  // descriptor is already in its log. Non-side-chat agents are untouched.
  ctx.effect(() => ctx.tools.guard((execution) => {
    if (execution.agent === undefined || !isSideChatAgent(execution.agent)) return undefined
    if (editableChildren.has(execution.agent.session.id)) return undefined
    if (READ_ONLY_TOOLS.has(execution.name)) return undefined
    auditGuardDenial('root', execution)
    return { reason: READ_ONLY_REASON }
  }), 'side-discussion: read-only guard')

  /** Latest durable parent model selection. */
  function parentModelSelection(events) {
    let selection
    for (const event of events) {
      if (event.type === 'model/selection' && event.data !== undefined) selection = event.data
    }
    return selection
  }

  /** Compose the child preset and a setup that installs the read-only policy. */
  async function childSetupFor(presetId) {
    const presets = ctx.get('agentPresets')
    let resolved
    try {
      resolved = await presets?.resolve?.(presetId)
    } catch {
      resolved = undefined
    }
    const setup = async (childCtx) => {
      if (resolved !== undefined) await presets.mount(childCtx, resolved.id)
    }
    return { resolved, setup }
  }

  /** One immutable user message for a Host-owned prompt. */
  function sideUserMessage(text) {
    return Object.freeze({
      id: randomUUID(),
      role: 'user',
      content: Object.freeze([{ type: 'text', text }]),
      source: Object.freeze({ kind: 'user' }),
    })
  }

  /**
   * Create the Plan B thread: a normal hidden Session/Agent (origin subagent)
   * owned by this plugin, never a managed activation. The child's completion
   * therefore has no manager settlement delivery to the parent.
   */
  async function createThread(body) {
    const parentSessionId = stringField(body, 'parentSessionId')
    const rawText = typeof body.text === 'string' ? body.text.trim() : ''
    const parent = await liveAgent(parentSessionId)
    if (parent === undefined) {
      throw new RouteError(409, 'parent-unavailable', 'the main session is not live; open it and try again')
    }
    // A side chat may not open another side chat: that would bypass the host's
    // delegation budget and nest read-only children without a visible boundary.
    if (isSideChatAgent(parent)) {
      throw new RouteError(409, 'nested-side-chat', 'a side discussion cannot start from another side discussion')
    }
    const agents = ctx.get('agents')
    if (agents?.create === undefined) {
      throw new RouteError(503, 'agents-unavailable', 'the agents service is unavailable')
    }
    const parentEvents = parent.session.snapshotEvents()
    const baseSeed = buildSeed(parentEvents) ?? []
    const { resolved, setup } = await childSetupFor(parent.session.header.agentPreset)
    const selection = parentModelSelection(parentEvents)
    const agentOptions = {
      provider: selection?.provider ?? parent.options.provider,
      model: selection?.model ?? parent.options.model,
      ...(selection?.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
    }
    const label = rawText !== '' ? rawText.split('\n')[0].slice(0, 72) : 'New thread'
    // Better Sidebar's auto-task detector deliberately ignores subagent-origin
    // sessions whose durable display title starts with "Side: ". The prefix is
    // only interoperability metadata: without Better Sidebar it is still a
    // readable title.
    const pinnedTitle = `Side: ${label}`
    const descriptor = {
      version: 3,
      mode: 'continuable',
      provider: 'side-discussion',
      label: pinnedTitle,
      ...(agentOptions.provider === undefined ? {} : { agentProvider: agentOptions.provider }),
      ...(agentOptions.model === undefined ? {} : { agentModel: agentOptions.model }),
    }
    const seed = baseSeed
    const childSessionId = `session-${randomUUID()}`
    let handle
    try {
      handle = await agents.create({
        sessionId: childSessionId,
        seed,
        inheritedEventCount: seed.length,
        meta: {
          ...(parent.session.header.cwd === undefined ? {} : { cwd: parent.session.header.cwd }),
          parentSession: parentSessionId,
          isSeeded: true,
          origin: 'subagent',
          delegationDepth: (parent.session.header.delegationDepth ?? 0) + 1,
          ...(resolved === undefined ? {} : { agentPreset: resolved.id }),
        },
        agentOptions,
        setup,
      })
    } catch (error) {
      throw new RouteError(500, 'create-failed', error && error.message ? error.message : 'could not create the side discussion')
    }
    // The descriptor must live AFTER the inherited cut. The history API's
    // validateAddress rejects a subagent projection whose descriptor seq is
    // below inheritedEventCount (the "descriptor is unavailable" diagnostic).
    try {
      handle.agent.session.append('subagent/descriptor', descriptor)
    } catch (error) {
      try { await handle.dispose() } catch { /* best effort */ }
      throw new RouteError(500, 'create-failed', error && error.message ? error.message : 'could not record the side discussion descriptor')
    }
    childHandles.set(childSessionId, handle)
    readOnlyChildren.add(childSessionId)
    applyChildReadOnly(handle.agent)
    captureChild(handle.agent)
    try {
      handle.agent.inbox.clear()
      if (rawText !== '') handle.agent.followup(sideUserMessage(rawText))
      try {
        ctx.get('sessionTitle')?.rename?.(handle.agent.session, pinnedTitle)
      } catch {
        // Cosmetic.
      }
      const firstOwnTurn = firstOwnTurnOf(handle.agent)
      return {
        childSessionId,
        parentSessionId,
        mode: 'custom',
        ...(firstOwnTurn === undefined ? {} : { firstOwnTurn }),
      }
    } catch (error) {
      try { await handle.dispose() } catch { /* best effort */ }
      childHandles.delete(childSessionId)
      throw new RouteError(500, 'create-failed', error && error.message ? error.message : 'could not start the side discussion')
    }
  }

  /** Resolve a live Plan B child, cold-resuming a persisted one. */
  async function ensureChildAgent(childSessionId, parentSessionId) {
    const live = ctx.get('agents')?.get?.(childSessionId)
    if (live !== undefined) {
      // Ownership is checked before the agent is handed to a route, so a main
      // session id can never be prompted, cancelled, or restricted here.
      if (!isSideChatAgent(live) || !parentMatches(live.session.header, parentSessionId)) {
        throw new RouteError(403, 'not-a-side-chat', 'the target session is not a side discussion of that parent')
      }
      return live
    }
    const agents = ctx.get('agents')
    let failure
    if (typeof agents?.resume === 'function') {
      let parent
      if (typeof parentSessionId === 'string') {
        try {
          parent = agents.get?.(parentSessionId)
          if (parent === undefined) {
            parent = (await ctx.get('sessionController')?.resolveAgent?.(parentSessionId))?.agent
          }
        } catch {
          parent = undefined
        }
      }
      const presetId = parent?.session?.header?.agentPreset ?? parent?.options?.agentPreset
      // Validate the durable log BEFORE resuming: resume followed by
      // applyChildReadOnly would otherwise hijack a main session.
      const stored = await readStoredChild(childSessionId)
      if (stored !== undefined) requireSideChat(stored.header, stored.events, parentSessionId)
      try {
        const { setup } = await childSetupFor(presetId)
        const handle = await agents.resume({ resumeSessionId: childSessionId, setup })
        childHandles.set(childSessionId, handle)
        if (stored === undefined
          && (!isSideChatAgent(handle.agent)
            || !parentMatches(handle.agent.session.header, parentSessionId))) {
          childHandles.delete(childSessionId)
          try {
            await handle.dispose()
          } catch {
            // The handle owned no restriction yet; a failed dispose only leaks it.
          }
          throw new RouteError(403, 'not-a-side-chat', 'the target session is not a side discussion of that parent')
        }
        applyChildReadOnly(handle.agent)
        captureChild(handle.agent)
        return handle.agent
      } catch (error) {
        if (error instanceof RouteError) throw error
        failure = error
      }
    }
    const controller = ctx.get('sessionController')
    try {
      const resolved = await controller?.resolveAgent?.(childSessionId)
      if (resolved?.agent !== undefined) {
        if (!isSideChatAgent(resolved.agent)
          || !parentMatches(resolved.agent.session.header, parentSessionId)) {
          throw new RouteError(403, 'not-a-side-chat', 'the target session is not a side discussion of that parent')
        }
        applyChildReadOnly(resolved.agent)
        return resolved.agent
      }
    } catch (error) {
      if (error instanceof RouteError) throw error
      failure = failure ?? error
    }
    const detail = failure && failure.message ? `: ${failure.message}` : ''
    throw new RouteError(409, 'child-unavailable', `the side discussion could not be resumed${detail}`)
  }

  /** Name an empty thread after its first user prompt. */
  function renameFirstPrompt(agent, text) {
    try {
      const events = agent.session.snapshotEvents()
      let markerSeq = -1
      for (const event of events) {
        if (event.type === 'session/end-seed' && event.data?.inherited === true) markerSeq = event.seq
      }
      const hasOwnUser = events.some((event) =>
        event.type === 'user/message' && event.seq > markerSeq)
      if (hasOwnUser) return
      const label = text.split('\n')[0].trim().slice(0, 72)
      if (label === '') return
      ctx.get('sessionTitle')?.rename?.(agent.session, `Side: ${label}`)
    } catch {
      // Cosmetic only.
    }
  }

  /** Plan B continuation: Host-owned prompt, no manager and no parent delivery. */
  async function promptThread(body) {
    const childSessionId = stringField(body, 'childSessionId')
    const parentSessionId = stringField(body, 'parentSessionId')
    const text = typeof body.text === 'string' ? body.text : ''
    const attachments = Array.isArray(body.attachments) ? body.attachments : []
    if (text.trim() === '' && attachments.length === 0) {
      throw new RouteError(400, 'empty-prompt', 'the prompt needs text or an attachment')
    }
    const agent = await ensureChildAgent(childSessionId, parentSessionId)
    renameFirstPrompt(agent, text.trim() === '' ? 'Image' : text)
    try {
      if (attachments.length === 0) {
        agent.followup(sideUserMessage(text))
      } else {
        const service = ctx.get('attachments')
        if (service?.admitPromptContent === undefined) {
          throw new RouteError(503, 'attachments-unavailable', 'the attachment service is unavailable')
        }
        const parts = []
        if (text.trim() !== '') parts.push({ type: 'text', text })
        for (const item of attachments) {
          if (item === null || typeof item !== 'object') continue
          const data = typeof item.data === 'string' ? item.data : ''
          if (data === '') continue
          const name = typeof item.name === 'string' && item.name !== '' ? item.name : undefined
          if (item.kind === 'file') {
            if (service.admitEncodedFile === undefined) {
              throw new RouteError(503, 'attachments-unavailable', 'file attachments are unavailable')
            }
            const ref = await service.admitEncodedFile({
              data,
              ...(name === undefined ? {} : { name }),
            })
            parts.push({ type: 'file', attachment: ref })
          } else {
            const mediaType = typeof item.mediaType === 'string' ? item.mediaType : ''
            if (mediaType === '') {
              throw new RouteError(400, 'attachment-rejected', 'image attachment is missing its media type')
            }
            parts.push({ type: 'image', mediaType, data, ...(name === undefined ? {} : { name }) })
          }
        }
        if (parts.length === 0) {
          throw new RouteError(400, 'empty-prompt', 'the attachments could not be read')
        }
        const content = await service.admitPromptContent(parts)
        agent.followup(Object.freeze({
          id: randomUUID(),
          role: 'user',
          content: Object.freeze(content),
          source: Object.freeze({ kind: 'user' }),
        }))
      }
    } catch (error) {
      if (error instanceof RouteError) throw error
      throw new RouteError(400, 'attachment-rejected', error && error.message ? error.message : 'could not attach the prompt content')
    }
    captureChild(agent)
    return { childSessionId, parentSessionId, accepted: true }
  }

  /** Model catalog for the custom composer's selector. */
  async function modelsThread(body) {
    const childSessionId = stringField(body, 'childSessionId')
    const controller = ctx.get('sessionController')
    let catalog = null
    try {
      catalog = await controller?.modelCatalog?.()
    } catch (error) {
      ctx.logger?.warn?.(`side-discussion: could not read the model catalog: ${String(error)}`)
    }
    let selection
    const agent = ctx.get('agents')?.get?.(childSessionId)
    try {
      selection = agent?.model?.current?.()
    } catch {
      selection = undefined
    }
    return {
      available: controller?.modelCatalog !== undefined,
      catalog,
      ...(selection === undefined ? {} : { selection }),
    }
  }

  /** Switch one live custom child's model through the agent-owned selection seam. */
  async function selectThreadModel(body) {
    const childSessionId = stringField(body, 'childSessionId')
    const provider = stringField(body, 'provider')
    const model = stringField(body, 'model')
    const agent = await ensureChildAgent(childSessionId, typeof body.parentSessionId === 'string' ? body.parentSessionId : undefined)
    try {
      agent.model.select({
        provider,
        model,
        ...(typeof body.reasoningEffort === 'string' && body.reasoningEffort !== ''
          ? { reasoningEffort: body.reasoningEffort }
          : {}),
      })
    } catch (error) {
      throw new RouteError(400, 'model-unavailable', error && error.message ? error.message : 'could not select the model')
    }
    return { childSessionId, provider, model }
  }

  /** Current permission state for the badge; in-memory per live child. */
  async function permissionsThread(body) {
    const childSessionId = stringField(body, 'childSessionId')
    return { childSessionId, editable: editableChildren.has(childSessionId) }
  }

  /** Explicit opt-in for write tools; the default stays read-only. */
  async function setThreadEditable(body) {
    if (body?.confirmed !== true) {
      throw new RouteError(400, 'confirmation-required', 'editing permission requires an explicit user confirmation')
    }
    const childSessionId = stringField(body, 'childSessionId')
    const editable = body.editable === true
    if (editable) {
      await ensureChildAgent(childSessionId, typeof body.parentSessionId === 'string' ? body.parentSessionId : undefined)
      const dispose = childRestrictions.get(childSessionId)
      if (dispose !== undefined) {
        try { dispose() } catch { /* stale */ }
        childRestrictions.delete(childSessionId)
      }
      editableChildren.add(childSessionId)
      return { childSessionId, editable: true }
    }
    editableChildren.delete(childSessionId)
    const agent = await ensureChildAgent(childSessionId, typeof body.parentSessionId === 'string' ? body.parentSessionId : undefined)
    applyChildReadOnly(agent)
    return { childSessionId, editable: false }
  }

  /** Stop the live Plan B child's current turn. */
  async function stopThread(body) {
    const childSessionId = stringField(body, 'childSessionId')
    const agent = await ensureChildAgent(childSessionId, typeof body.parentSessionId === 'string' ? body.parentSessionId : undefined)
    try {
      agent.cancel({ kind: 'user' }, { keepInbox: true })
    } catch (error) {
      throw new RouteError(409, 'stop-failed', error && error.message ? error.message : 'could not stop the side discussion')
    }
    return { childSessionId, accepted: true }
  }

  /** First turn owned by the child (all earlier turns belong to the seed). */
  function firstOwnTurnOf(agent) {
    try {
      const events = agent.session.snapshotEvents()
      let markerSeq = -1
      for (const event of events) {
        if (event.type === 'session/end-seed' && event.data && event.data.inherited === true) markerSeq = event.seq
      }
      let last = 0
      for (const event of events) {
        if (markerSeq >= 0 && event.seq >= markerSeq) break
        if (event.type === 'turn/start' && event.data && Number.isFinite(event.data.turn)) {
          last = Math.max(last, event.data.turn)
        }
      }
      return last + 1
    } catch {
      return undefined
    }
  }

  /** Capture a live child's header and durable log for a later save. */
  function captureChild(agent) {
    if (agent === undefined) return
    const remember = () => {
      try {
        childSnapshots.set(agent.id, {
          header: { ...agent.session.header },
          events: agent.session.snapshotEvents(),
        })
      } catch (error) {
        ctx.logger?.warn?.(`side-discussion: could not mirror the child log: ${String(error)}`)
      }
    }
    remember()
    if (childListeners.has(agent.id)) return
    const dispose = agent.ctx.on('session/event', (_session, event) => {
      if (event.type === 'turn/end' || event.type === 'assistant/message') remember()
    })
    childListeners.set(agent.id, dispose)
  }

  /**
   * Read a stored child's header and durable log when no live agent or mirror
   * exists. This is the page-reload/restart path: the child tab keeps its id
   * in localStorage and the history is still on disk, but nothing in this
   * process holds the Agent.
   */
  async function readStoredChild(childSessionId) {
    const persistence = ctx.get('sessionPersistence')
    if (typeof persistence?.open !== 'function') return undefined
    let handle
    try {
      handle = await persistence.open(childSessionId, 'read')
      const { events } = await handle.read()
      if (!Array.isArray(events)) return undefined
      return { header: handle.header, events: [...events] }
    } catch (error) {
      ctx.logger?.warn?.(`side-discussion: could not read the stored child log: ${String(error)}`)
      return undefined
    } finally {
      if (handle !== undefined) {
        try {
          await handle.close()
        } catch {
          // A read handle owns no lease; a failed close only leaks a cursor.
        }
      }
    }
  }

  /**
   * Read one child's header and events without resuming or mutating it. Used by
   * routes that must prove the child belongs to the parent before acting.
   */
  async function childIdentity(childSessionId) {
    const live = ctx.get('agents')?.get?.(childSessionId)
    if (live !== undefined) {
      return { header: live.session.header, events: live.session.snapshotEvents() }
    }
    const snapshot = childSnapshots.get(childSessionId)
    if (snapshot !== undefined) return { header: snapshot.header, events: snapshot.events }
    return readStoredChild(childSessionId)
  }

  /** Find the live Agent for a session, resuming an ordinary one when needed. */
  async function liveAgent(sessionId) {
    const agents = ctx.get('agents')
    const live = agents?.get?.(sessionId)
    if (live !== undefined) return live
    const controller = ctx.get('sessionController')
    const resolved = await controller?.resolveAgent?.(sessionId)
    if (resolved && resolved.agent) return resolved.agent
    return undefined
  }

  /** The workspace that holds one session, if any. */
  function workspaceOf(sessionId) {
    const registry = ctx.get('workspaceRegistry')
    const workspaces = registry?.list?.() ?? []
    return workspaces.find(workspace => Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId))
  }

  /** Start one managed continuable side discussion from a first message. */
  async function start(body) {
    const parentSessionId = stringField(body, 'parentSessionId')
    const text = stringField(body, 'text')
    const parent = await liveAgent(parentSessionId)
    if (parent === undefined) {
      throw new RouteError(409, 'parent-unavailable', 'the main session is not live; open it and try again')
    }
    const controller = new AbortController()
    const childId = randomUUID()
    readOnlyChildren.add(childId)
    let activation
    try {
      activation = await ctx.subagents.startActivation({
        provider: 'side-discussion',
        parent,
        childId,
        label: text.split('\n')[0].slice(0, 72),
        prompt: [{ type: 'text', text }],
        delivery: 'caller',
        signal: controller.signal,
      })
    } catch (error) {
      readOnlyChildren.delete(childId)
      controller.abort()
      throw new RouteError(409, 'start-failed', error && error.message ? error.message : 'could not start the side discussion')
    }
    readOnlyChildren.add(activation.childId)
    controllers.set(activation.childId, controller)
    const childAgent = ctx.get('agents')?.get?.(activation.childId)
    applyChildReadOnly(childAgent)
    captureChild(childAgent)
    const firstOwnTurn = childAgent === undefined ? undefined : firstOwnTurnOf(childAgent)
    void activation.result.then(
      () => { controllers.delete(activation.childId) },
      () => { controllers.delete(activation.childId) },
    )
    return {
      childSessionId: activation.childId,
      parentSessionId,
      name: activation.name,
      ...(firstOwnTurn === undefined ? {} : { firstOwnTurn }),
    }
  }

  /** Save the child's complete history as a normal top-level session. */
  async function save(body) {
    const childSessionId = stringField(body, 'childSessionId')
    const parentSessionId = stringField(body, 'parentSessionId')
    const agents = ctx.get('agents')
    const liveChild = agents?.get?.(childSessionId)
    const snapshot = childSnapshots.get(childSessionId)
    let header
    let events
    if (liveChild !== undefined) {
      header = liveChild.session.header
      events = liveChild.session.snapshotEvents()
    } else if (snapshot !== undefined) {
      header = snapshot.header
      events = snapshot.events
    } else {
      const stored = await readStoredChild(childSessionId)
      if (stored === undefined) {
        throw new RouteError(409, 'child-unavailable', 'the side discussion has no readable history to save')
      }
      header = stored.header
      events = stored.events
    }
    requireSideChat(header, events, parentSessionId)
    if (!hasConversation(events)) {
      throw new RouteError(409, 'child-empty', 'the side discussion has no history to save')
    }
    const seed = buildSeed(events)
    if (seed === undefined) {
      throw new RouteError(409, 'child-empty', 'the side discussion has no history to save')
    }
    const presets = ctx.get('agentPresets')
    let resolved
    try {
      resolved = await presets?.resolve?.(header.agentPreset)
    } catch {
      resolved = undefined
    }
    const setup = async (agentCtx) => {
      if (resolved !== undefined) await presets.mount(agentCtx, resolved.id)
    }
    const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
    const sessionId = `session-${randomUUID()}`
    let handle
    try {
      handle = await agents.create({
        sessionId,
        seed,
        inheritedEventCount: seed.length,
        meta: {
          ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
          isSeeded: true,
          ...(resolved === undefined ? {} : { agentPreset: resolved.id }),
        },
        ...(selection === undefined
          ? {}
          : { agentOptions: { provider: selection.provider, model: selection.model } }),
        setup,
      })
    } catch (error) {
      ctx.logger?.warn?.(`side-discussion: could not create the saved session: ${String(error)}`)
      throw new RouteError(500, 'save-failed', error && error.message ? error.message : 'could not create the saved session')
    }
    const workspace = workspaceOf(parentSessionId)
    if (workspace !== undefined) {
      try {
        await workspace.attachSession(sessionId)
      } catch (error) {
        // The saved session is still a top-level Session even when it lands in
        // Ungrouped; do not fail the save for a workspace bookkeeping error.
        ctx.logger?.warn?.(`side-discussion: saved session could not join its workspace: ${String(error)}`)
      }
    }
    try {
      ctx.get('sessionTitle')?.rename?.(handle.agent.session, 'Side chat')
    } catch {
      // A title is cosmetic; the saved session is already usable.
    }
    return { sessionId }
  }

  /** Append one handoff user message without waking the main session. */
  function appendHandoff(parent, message) {
    parent.session.append('user/message', message, { surfaceOp: 'append' })
  }

  /**
   * Append now when idle, otherwise wait for the parent's next turn/end.
   *
   * A queued append must NOT run inside the `session/event` observer: the Host
   * publishes that event synchronously from `Session.commit()` while the
   * session still flags itself as appending, and `Session.append()` then throws
   * "session append cannot reenter while another append is being published".
   * Appending from the observer therefore lost every queued handoff to a caught
   * warning (defect D-2.5.1-5). The append is deferred to a macrotask, which
   * leaves the publication window, and re-checks the running state because a
   * new turn may have opened in the meantime.
   *
   * @param meta - handoff identity recorded in the delivery audit entry.
   * @returns whether the handoff is queued instead of already appended.
   */
  function queueHandoff(parent, message, meta = {}) {
    // The route handler itself never runs inside a publication window, so an
    // idle parent takes the immediate path.
    if (!agentIsRunning(parent)) {
      appendHandoff(parent, message)
      return false
    }
    let dispose = () => {}
    let settled = false
    let inFlight = false
    const finish = () => {
      if (settled) return
      settled = true
      pendingHandoffDisposers.delete(dispose)
      dispose()
    }
    const auditDelivery = (ok, error) => {
      auditHandoff({
        time: new Date().toISOString(),
        method: 'handoff',
        stage: 'append',
        ok,
        ...meta,
        ...(error === undefined ? {} : { error: String(error) }),
      })
    }
    const run = (retriesLeft) => {
      if (settled || unloaded) {
        inFlight = false
        return
      }
      let failure
      try {
        // A new turn opened before this append left the publication window;
        // that turn's own turn/end schedules the next attempt.
        if (agentIsRunning(parent)) {
          inFlight = false
          return
        }
        appendHandoff(parent, message)
      } catch (error) {
        failure = error
      }
      if (failure === undefined) {
        inFlight = false
        auditDelivery(true)
        finish()
        return
      }
      if (retriesLeft > 0) {
        setTimeout(() => run(retriesLeft - 1), HANDOFF_APPEND_RETRY_MS)
        return
      }
      inFlight = false
      ctx.logger?.warn?.(`side-discussion: queued handoff could not be appended: ${String(failure)}`)
      auditDelivery(false, failure)
      finish()
    }
    const attempt = () => {
      if (settled || inFlight) return
      inFlight = true
      setImmediate(() => run(HANDOFF_APPEND_RETRIES))
    }
    dispose = parent.ctx.on('session/event', (_session, event) => {
      if (event.type !== 'turn/end') return
      attempt()
    })
    pendingHandoffDisposers.add(dispose)
    // Close the race with a turn/end that fired between the running check and
    // this subscription.
    if (!agentIsRunning(parent)) {
      try {
        appendHandoff(parent, message)
      } catch (error) {
        ctx.logger?.warn?.(`side-discussion: handoff could not be appended: ${String(error)}`)
        auditDelivery(false, error)
      } finally {
        finish()
      }
      return false
    }
    return true
  }

  function handoffFields(body) {
    if (body === null || typeof body !== 'object' || body.confirmed !== true) {
      throw new RouteError(400, 'confirmation-required', 'a handoff requires explicit user confirmation')
    }
    const childSessionId = stringField(body, 'childSessionId')
    const parentSessionId = stringField(body, 'parentSessionId')
    const intent = typeof body.intent === 'string' && body.intent !== '' ? body.intent : 'inform'
    if (!HANDOFF_INTENTS.has(intent)) {
      throw new RouteError(400, 'bad-intent', `unknown handoff intent "${intent}"`)
    }
    const content = stringField(body, 'content')
    const summary = handoffSummary(body.summary, content)
    return { childSessionId, parentSessionId, intent, content, summary }
  }

  /** Deliver one user-confirmed handoff; inform is durable but does not wake. */
  async function handoff(body) {
    const request = handoffFields(body)
    const parent = await resolveParentAgent(ctx, request.parentSessionId)
    if (parent === undefined) {
      throw new RouteError(409, 'parent-unavailable', 'the main session is not live; open it and try again')
    }
    const child = await childIdentity(request.childSessionId)
    if (child === undefined) {
      throw new RouteError(403, 'not-a-side-chat', 'the handoff child is not a readable side discussion')
    }
    requireSideChat(child.header, child.events, request.parentSessionId)
    const handoffId = `handoff-${randomUUID()}`
    const message = handoffMessage({ ...request, handoffId })
    if (request.intent === 'inform') {
      const queued = queueHandoff(parent, message, {
        handoffId,
        childSessionId: request.childSessionId,
        parentSessionId: request.parentSessionId,
        intent: request.intent,
      })
      return { handoffId, intent: request.intent, queued, woke: false }
    }
    const queued = agentIsRunning(parent)
    parent.followup(message)
    return { handoffId, intent: request.intent, queued, woke: true }
  }

  /** User pressed "let the main session continue" on an informational card. */
  async function handoffContinue(body) {
    if (body === null || typeof body !== 'object' || body.confirmed !== true) {
      throw new RouteError(400, 'confirmation-required', 'continuing a handoff requires explicit user confirmation')
    }
    const handoffId = stringField(body, 'handoffId')
    const parentSessionId = stringField(body, 'parentSessionId')
    const parent = await resolveParentAgent(ctx, parentSessionId)
    if (parent === undefined) {
      throw new RouteError(409, 'parent-unavailable', 'the main session is not live; open it and try again')
    }
    const original = parent.session.snapshotEvents().find((event) =>
      event.type === 'user/message'
      && event.data?.source?.handoffId === handoffId)
    if (original === undefined) {
      throw new RouteError(404, 'handoff-not-found', 'the handoff is no longer in the main session')
    }
    const source = original.data.source
    if (source.handoffIntent !== 'inform') {
      throw new RouteError(409, 'already-active', 'this handoff was already active')
    }
    const alreadyContinued = parent.session.snapshotEvents().some((event) =>
      event.type === 'user/message'
      && event.data?.source?.handoffRef === handoffId)
    if (alreadyContinued) {
      throw new RouteError(409, 'already-active', 'this handoff was already continued')
    }
    // A continue queued in the Host inbox is not in the durable log yet, so the
    // log scan above cannot see it. Track the in-flight continue per handoff so
    // a second press cannot wake the main session twice (defect D-2.5.1-6).
    const pendingKey = `${parentSessionId}\u0000${handoffId}`
    const pending = pendingContinues.get(pendingKey)
    if (pending !== undefined) {
      if (pending.until > Date.now()) {
        throw new RouteError(409, 'already-active', 'this handoff is already being continued')
      }
      pending.dispose()
      pendingContinues.delete(pendingKey)
    }
    const request = {
      childSessionId: typeof source.handoffChild === 'string' ? source.handoffChild : '',
      parentSessionId,
      intent: 'continue',
      content: `Continue the side-chat handoff ${handoffId}. Use the earlier handoff message in this session as the task and act on it now.`,
      summary: typeof source.handoffSummary === 'string' ? source.handoffSummary : '',
    }
    const message = handoffMessage({ ...request, handoffId: `handoff-${randomUUID()}`, handoffRef: handoffId })
    const queued = agentIsRunning(parent)
    let disposePending = () => {}
    disposePending = parent.ctx.on('session/event', (_session, event) => {
      // The follow-up landed in the durable log: the log scan takes over.
      if (event.type !== 'user/message' || event.data?.source?.handoffRef !== handoffId) return
      const entry = pendingContinues.get(pendingKey)
      if (entry === undefined || entry.dispose !== disposePending) return
      pendingContinues.delete(pendingKey)
      disposePending()
    })
    pendingContinues.set(pendingKey, {
      until: Date.now() + PENDING_CONTINUE_TTL_MS,
      dispose: disposePending,
    })
    try {
      parent.followup(message)
    } catch (error) {
      pendingContinues.delete(pendingKey)
      disposePending()
      throw error
    }
    return { handoffId: message.source.handoffId, intent: 'continue', queued, woke: true }
  }

  const methods = {
    async create(body) { return { ok: true, ...(await createThread(body)) } },
    async prompt(body) { return { ok: true, ...(await promptThread(body)) } },
    async stop(body) { return { ok: true, ...(await stopThread(body)) } },
    async models(body) { return { ok: true, ...(await modelsThread(body)) } },
    async 'select-model'(body) { return { ok: true, ...(await selectThreadModel(body)) } },
    async permissions(body) { return { ok: true, ...(await permissionsThread(body)) } },
    async 'set-editable'(body) { return { ok: true, ...(await setThreadEditable(body)) } },
    async start(body) { return { ok: true, ...(await start(body)) } },
    async save(body) { return { ok: true, ...(await save(body)) } },
    async handoff(body) { return { ok: true, ...(await handoff(body)) } },
    async 'handoff-continue'(body) { return { ok: true, ...(await handoffContinue(body)) } },
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/side-discussion/api',
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection(req)
      if (rejection !== undefined) {
        writeJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'forbidden' } })
        return
      }
      if (req.method !== 'POST') {
        writeJson(res, 405, { ok: false, error: { code: 'method-error', message: 'method not allowed' } })
        return
      }
      const pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname
      const method = pathname.startsWith('/side-discussion/api/')
        ? pathname.slice('/side-discussion/api/'.length)
        : undefined
      if (method === undefined || method.includes('/') || !Object.hasOwn(methods, method)) {
        writeJson(res, 404, { ok: false, error: { code: 'not-found', message: 'unknown side-discussion method' } })
        return
      }
      try {
        const body = await readJson(req, 16 * 1024 * 1024)
        const audit = method === 'handoff' || method === 'handoff-continue'
          ? {
            time: new Date().toISOString(),
            method,
            headers: {
              referer: req.headers.referer,
              origin: req.headers.origin,
              userAgent: req.headers['user-agent'],
            },
            body: body !== null && typeof body === 'object'
              ? {
                childSessionId: body.childSessionId,
                parentSessionId: body.parentSessionId,
                intent: body.intent,
                confirmed: body.confirmed,
              }
              : undefined,
          }
          : undefined
        try {
          const value = await methods[method](body)
          if (audit !== undefined) {
            audit.ok = true
            audit.handoffId = value && value.handoffId
            audit.queued = value && value.queued
            audit.woke = value && value.woke
            auditHandoff(audit)
          }
          writeJson(res, 200, value)
        } catch (error) {
          if (audit !== undefined) {
            audit.ok = false
            audit.error = error && error.code ? error.code : 'internal'
            audit.message = error && error.message ? error.message : undefined
            auditHandoff(audit)
          }
          throw error
        }
      } catch (error) {
        const status = error instanceof RouteError ? error.status : 500
        const code = error instanceof RouteError ? error.code : 'internal'
        const message = error && error.message ? error.message : 'side-discussion request failed'
        ctx.logger?.warn?.(`side-discussion: ${method} failed: ${message}`)
        writeJson(res, status, { ok: false, error: { code, message } })
      }
    },
  }), 'side-discussion: JSON routes')
}

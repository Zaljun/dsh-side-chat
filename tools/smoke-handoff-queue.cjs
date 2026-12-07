/**
 * Host-side contract smoke for queued handoff delivery and continue idempotence.
 *
 * The fake parent mirrors the Host semantics read from `@deepseek-ai/dsh-session`:
 *   - `Session.commit()` publishes `session/event` SYNCHRONOUSLY while the
 *     session still flags itself as appending;
 *   - `Session.append()` refuses a reentrant append with
 *     "session append cannot reenter while another append is being published";
 *   - `followup()` queues into the Host inbox while a turn is open, so the
 *     follow-up is not in the durable log until the next turn starts.
 *
 * A plugin that appends a queued handoff from inside the `turn/end` observer
 * therefore loses it (defect D-2.5.1-5), and a plugin that only scans the log
 * for an earlier continue cannot see a queued one (defect D-2.5.1-6).
 *
 * Run with any Node 22+:
 *
 *   node tools/smoke-handoff-queue.cjs
 */
'use strict';

const { EventEmitter } = require('node:events');
const { mkdirSync, readFileSync, rmSync, existsSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REENTRANT = 'session append cannot reenter while another append is being published';
const AUDIT_DIR = path.join(__dirname, '..', '.tmp', 'smoke-handoff-audit');
const AUDIT_FILE = path.join(AUDIT_DIR, 'dsh-side-discussion-handoff.log');

let checks = 0;
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  checks += 1;
  console.log(`ok - ${message}`);
};
const equal = (actual, expected, message) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`ASSERT: ${message} (expected ${e}, got ${a})`);
  checks += 1;
  console.log(`ok - ${message}`);
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Let a deferred append (setImmediate) and its microtasks settle. */
const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await delay(20);
};

function fakeRequest(url, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = url;
  req.headers = {};
  process.nextTick(() => {
    req.emit('data', Buffer.from(JSON.stringify(body), 'utf8'));
    req.emit('end');
  });
  return req;
}

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(chunk) {
      this.body = chunk;
    },
  };
}

/** A parent agent whose Session reproduces the Host publication window. */
function makeParent({ appendFailure } = {}) {
  const events = [];
  const observers = new Set();
  const hostWarnings = [];
  const followups = [];
  const inbox = [];
  let appending = false;
  let turn = 0;

  const session = {
    id: 'session-parent',
    header: { id: 'session-parent', origin: 'main', cwd: 'C:/work' },
    snapshotEvents: () => events.slice(),
    append(type, data, opts) {
      if (appending) throw new Error(REENTRANT);
      const isHandoff = type === 'user/message' && data?.source?.handoffSource !== undefined;
      if (isHandoff && appendFailure !== undefined) throw new Error(appendFailure);
      const event = { type, seq: events.length, time: Date.now(), data, ...(opts ?? {}) };
      appending = true;
      try {
        events.push(event);
        const snapshot = [...observers];
        for (const callback of snapshot) {
          // Host: invokeContainedSessionObservers() contains listener throws.
          try {
            callback(session, event);
          } catch (error) {
            hostWarnings.push(`session "${session.id}": session/event listener threw: ${String(error)}`);
          }
        }
      } finally {
        appending = false;
      }
      return event;
    },
  };

  const running = () => {
    let open = false;
    for (const event of events) {
      if (event.type === 'turn/start') open = true;
      else if (event.type === 'turn/end') open = false;
    }
    return open;
  };

  const agent = {
    id: 'session-parent',
    session,
    options: {},
    ctx: {
      on(name, handler) {
        if (name !== 'session/event') throw new Error(`unexpected subscription: ${name}`);
        observers.add(handler);
        return () => observers.delete(handler);
      },
    },
    followup(message) {
      followups.push(message);
      // Host: an open turn queues the follow-up into the next-turn inbox.
      if (running()) {
        inbox.push(message);
        return;
      }
      session.append('user/message', message, { surfaceOp: 'append' });
      session.append('turn/start', { turn: ++turn });
    },
  };

  return {
    agent,
    events,
    hostWarnings,
    followups,
    inbox,
    observers,
    running,
    startTurn: () => session.append('turn/start', { turn: ++turn }),
    endTurn: () => session.append('turn/end', { turn, reason: { kind: 'completed' } }),
    /** Host: the next turn start drains the queued follow-ups into the log. */
    startNextTurn: () => {
      session.append('turn/start', { turn: ++turn });
      const queued = inbox.splice(0, inbox.length);
      for (const message of queued) {
        session.append('user/message', message, { surfaceOp: 'append' });
      }
      return queued.length;
    },
    handoffs: () => events.filter((event) =>
      event.type === 'user/message' && event.data?.source?.handoffSource !== undefined),
    handoffTexts: () => events
      .filter((event) => event.type === 'user/message' && event.data?.source?.handoffSource !== undefined)
      .map((event) => event.data.content[0].text),
  };
}

const auditRecords = () => {
  if (!existsSync(AUDIT_FILE)) return [];
  return readFileSync(AUDIT_FILE, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
};

async function main() {
  rmSync(AUDIT_DIR, { recursive: true, force: true });
  mkdirSync(AUDIT_DIR, { recursive: true });
  // auditHandoff() writes into os.tmpdir(), which reads these on every call.
  process.env.TEMP = AUDIT_DIR;
  process.env.TMP = AUDIT_DIR;

  const unhandled = [];
  process.on('unhandledRejection', (reason) => unhandled.push(String(reason)));

  let parent = makeParent();
  let route;
  const cleanups = [];
  const warnings = [];
  const sideChild = {
    id: 'session-child',
    session: {
      id: 'session-child',
      header: { id: 'session-child', origin: 'subagent', parentSession: 'session-parent' },
      snapshotEvents: () => [{ type: 'subagent/descriptor', data: { provider: 'side-discussion' } }],
    },
  };
  const ctx = {
    get: (name) => (name === 'agents'
      ? {
        get: (id) => {
          if (id === 'session-parent') return parent.agent
          if (id === 'session-child') return sideChild
          return undefined
        },
      }
      : undefined),
    effect: (fn) => {
      const result = fn();
      if (typeof result === 'function') cleanups.push(result);
      return () => {};
    },
    logger: { warn: (...parts) => warnings.push(parts.join(' ')) },
    tools: { guard: () => () => {}, restrict: () => () => {} },
    subagents: { registerProvider: () => () => {} },
    webServer: {
      register(options) {
        route = options.handler;
        return () => {};
      },
    },
    connection: { requestRejection: () => undefined },
  };

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);

  const post = async (method, body) => {
    const res = fakeResponse();
    await route(fakeRequest(`/side-discussion/api/${method}`, body), res);
    return { status: res.statusCode, value: res.body === '' ? undefined : JSON.parse(res.body) };
  };
  const inform = (content) => post('handoff', {
    childSessionId: 'session-child',
    parentSessionId: 'session-parent',
    intent: 'inform',
    content,
    summary: content,
    confirmed: true,
  });
  const unload = () => {
    for (const dispose of cleanups.splice(0, cleanups.length).reverse()) dispose();
  };

  // --- 1. Idle parent: immediate append (G1 baseline) -----------------------
  parent = makeParent();
  warnings.length = 0;
  const idle = await inform('idle handoff');
  equal(idle.status, 200, 'idle inform returns 200');
  equal(idle.value.queued, false, 'idle inform is not queued');
  equal(idle.value.woke, false, 'idle inform does not wake');
  equal(parent.handoffs().length, 1, 'idle inform appended one message');
  equal(parent.handoffs()[0].surfaceOp, 'append', 'idle inform uses surfaceOp append');
  equal(parent.hostWarnings.length, 0, 'idle inform triggered no Host listener warning');
  equal(warnings.length, 0, 'idle inform triggered no plugin warning');

  // --- 2. Running parent, Host-synchronous observers (G2 regression) --------
  parent = makeParent();
  warnings.length = 0;
  parent.startTurn();
  const queued = await inform('queued handoff');
  equal(queued.status, 200, 'running inform returns 200');
  equal(queued.value.queued, true, 'running inform is queued');
  equal(parent.observers.size, 1, 'running inform subscribed to session/event');
  parent.endTurn();
  equal(parent.handoffs().length, 0, 'nothing is appended inside the publication window');
  await flush();
  equal(parent.handoffs().length, 1, 'queued inform is appended after the window');
  equal(warnings.length, 0, 'queued inform triggered no plugin warning');
  equal(parent.hostWarnings.length, 0, 'queued inform triggered no Host listener warning');
  equal(parent.observers.size, 0, 'queued inform released its subscription');
  const delivered = parent.handoffs()[0].data.source;
  equal(delivered.handoffId, queued.value.handoffId, 'delivered message carries the handoff id');
  equal(delivered.handoffIntent, 'inform', 'delivered message keeps the inform intent');
  equal(delivered.handoffChild, 'session-child', 'delivered message keeps the child id');
  equal(delivered.handoffParent, 'session-parent', 'delivered message keeps the parent id');
  const deliveredAudit = auditRecords().filter((record) =>
    record.stage === 'append' && record.handoffId === queued.value.handoffId);
  equal(deliveredAudit.length, 1, 'delivery is audited once');
  equal(deliveredAudit[0].ok, true, 'delivery audit records success');

  // --- 3. A new turn opens before the deferred append ----------------------
  parent = makeParent();
  warnings.length = 0;
  parent.startTurn();
  const reopened = await inform('reopened handoff');
  equal(reopened.value.queued, true, 'reopened inform is queued');
  parent.endTurn();
  parent.startTurn();
  await flush();
  equal(parent.handoffs().length, 0, 'no append while the parent runs again');
  equal(parent.observers.size, 1, 'the subscription waits for the next turn/end');
  parent.endTurn();
  await flush();
  equal(parent.handoffs().length, 1, 'the next turn/end delivers exactly one message');
  equal(parent.observers.size, 0, 'the subscription is released after delivery');
  equal(warnings.length, 0, 'reopened inform triggered no plugin warning');

  // --- 4. The Host keeps refusing the append -------------------------------
  parent = makeParent({ appendFailure: 'storage offline' });
  warnings.length = 0;
  parent.startTurn();
  const refused = await inform('refused handoff');
  equal(refused.value.queued, true, 'refused inform is queued');
  parent.endTurn();
  await delay(600);
  equal(parent.handoffs().length, 0, 'a refused append delivers nothing');
  equal(parent.observers.size, 0, 'a refused append releases its subscription');
  assert(warnings.some((line) => line.includes('queued handoff could not be appended')),
    'a refused append warns');
  const refusedAudit = auditRecords().filter((record) =>
    record.stage === 'append' && record.handoffId === refused.value.handoffId);
  equal(refusedAudit.length, 1, 'a refused append is audited once');
  equal(refusedAudit[0].ok, false, 'the refusal audit records failure');
  assert(String(refusedAudit[0].error).includes('storage offline'), 'the refusal audit keeps the reason');

  // --- 5. Two queued handoffs keep their order -----------------------------
  parent = makeParent();
  warnings.length = 0;
  parent.startTurn();
  const first = await inform('FIRST marker');
  const second = await inform('SECOND marker');
  equal([first.value.queued, second.value.queued], [true, true], 'both handoffs are queued');
  parent.endTurn();
  await flush();
  equal(parent.handoffs().length, 2, 'both queued handoffs are delivered');
  const texts = parent.handoffTexts();
  assert(texts[0].includes('FIRST marker') && texts[1].includes('SECOND marker'),
    'queued handoffs are delivered in request order');
  equal(warnings.length, 0, 'two queued handoffs triggered no plugin warning');

  // --- 6. Unload while queued ---------------------------------------------
  parent = makeParent();
  warnings.length = 0;
  parent.startTurn();
  const dropped = await inform('dropped handoff');
  equal(dropped.value.queued, true, 'unload-case inform is queued');
  unload();
  parent.endTurn();
  await flush();
  equal(parent.handoffs().length, 0, 'an unloaded plugin appends nothing');
  equal(warnings.length, 0, 'an unloaded plugin warns nothing');

  // --- 7. Continue twice while the parent runs (G7 regression) ------------
  parent = makeParent();
  warnings.length = 0;
  const card = await inform('card handoff');
  parent.startTurn();
  const continueBody = {
    handoffId: card.value.handoffId,
    parentSessionId: 'session-parent',
    confirmed: true,
  };
  const firstContinue = await post('handoff-continue', continueBody);
  equal(firstContinue.status, 200, 'the first continue returns 200');
  equal(firstContinue.value.woke, true, 'the first continue wakes the main session');
  equal(parent.followups.length, 1, 'the first continue queued one follow-up');
  const secondContinue = await post('handoff-continue', continueBody);
  equal(secondContinue.status, 409, 'the second continue returns 409');
  equal(secondContinue.value.error.code, 'already-active', 'the second continue is already-active');
  equal(parent.followups.length, 1, 'the second continue queued no follow-up');
  equal(parent.startNextTurn(), 1, 'the queued follow-up lands in the log');
  await flush();
  const thirdContinue = await post('handoff-continue', continueBody);
  equal(thirdContinue.status, 409, 'a continue after the landing returns 409');
  equal(thirdContinue.value.error.code, 'already-active', 'a continue after the landing is already-active');
  equal(parent.followups.length, 1, 'a continue after the landing queued no follow-up');
  // The two 409s are logged by the route as failed requests; only a delivery
  // failure would mean the continue was lost.
  assert(!warnings.some((line) => line.includes('could not be appended')),
    'duplicate continues triggered no delivery warning');

  // --- 8. Continue twice while the parent is idle -------------------------
  parent = makeParent();
  const idleCard = await inform('idle card handoff');
  const idleContinue = { handoffId: idleCard.value.handoffId, parentSessionId: 'session-parent', confirmed: true };
  equal((await post('handoff-continue', idleContinue)).status, 200, 'an idle continue returns 200');
  equal((await post('handoff-continue', idleContinue)).status, 409, 'an idle repeat continue returns 409');
  equal(parent.followups.length, 1, 'an idle repeat continue queued no follow-up');

  // --- 9. A non-inform handoff cannot be continued ------------------------
  parent = makeParent();
  parent.agent.session.append('user/message', {
    id: 'm1',
    role: 'user',
    content: [{ type: 'text', text: 'already active' }],
    source: {
      kind: 'user',
      handoffSource: 'plugin:dsh-side-discussion',
      handoffId: 'handoff-active',
      handoffIntent: 'continue',
      handoffChild: 'session-child',
      handoffParent: 'session-parent',
    },
  });
  const activeContinue = await post('handoff-continue', {
    handoffId: 'handoff-active',
    parentSessionId: 'session-parent',
    confirmed: true,
  });
  equal(activeContinue.status, 409, 'continuing an active handoff returns 409');
  equal(activeContinue.value.error.code, 'already-active', 'continuing an active handoff is already-active');
  equal(parent.followups.length, 0, 'continuing an active handoff queued nothing');

  // --- 10. An unknown handoff cannot be continued -------------------------
  parent = makeParent();
  const unknown = await post('handoff-continue', {
    handoffId: 'handoff-missing',
    parentSessionId: 'session-parent',
    confirmed: true,
  });
  equal(unknown.status, 404, 'continuing an unknown handoff returns 404');
  equal(unknown.value.error.code, 'handoff-not-found', 'continuing an unknown handoff is handoff-not-found');

  // --- 11. A queued inform must never wake the main session ---------------
  parent = makeParent();
  parent.startTurn();
  await inform('no wake handoff');
  parent.endTurn();
  await flush();
  equal(parent.followups.length, 0, 'a queued inform queued no follow-up');

  equal(unhandled.length, 0, 'no unhandled rejection was raised');
  console.log(`SMOKE OK (handoff queue) - ${checks} checks`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

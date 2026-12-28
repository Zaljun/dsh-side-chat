/**
 * Host-side contract smoke for the JSON route boundary.
 *
 * Covers the part of `/side-discussion/api` that must not regress when the
 * handlers change: auth rejection, method handling, unknown methods, bad JSON,
 * the body limit, and the documented RouteError status/code pairs.
 *
 * Run with any Node 22+:
 *
 *   node tools/smoke-routes.cjs
 */
'use strict';

const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-routes-'));

const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`ok - ${message}`);
};

const equal = (actual, expected, message) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`ASSERT: ${message} (expected ${e}, got ${a})`);
  console.log(`ok - ${message}`);
};

const PREFIX = '/side-discussion/api';

function fakeRequest({ method = 'POST', url = `${PREFIX}/save`, body, raw, tooLarge = false, headers = {} }) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = {
    host: '127.0.0.1:8178',
    'content-type': 'application/json',
    'x-dsh-side-discussion': '1',
    ...headers,
  };
  req.destroyed = false;
  req.pause = () => {};
  req.destroy = () => {
    req.destroyed = true;
  };
  process.nextTick(() => {
    if (tooLarge) {
      req.emit('data', Buffer.alloc(16 * 1024 * 1024 + 1, 0x20));
      return;
    }
    if (raw !== undefined) req.emit('data', Buffer.from(raw, 'utf8'));
    else if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body), 'utf8'));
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

async function main() {
  let registration;
  let rejection;
  let rootGuard;
  let registeredProvider;
  const warnings = [];

  const services = new Map();
  const ctx = {
    get: (name) => services.get(name),
    effect: (fn) => {
      fn();
      return () => {};
    },
    logger: { warn: (...parts) => warnings.push(parts.join(' ')) },
    tools: {
      guard(fn) {
        rootGuard = fn;
        return () => {};
      },
      restrict: () => () => {},
    },
    subagents: {
      registerProvider: (provider) => {
        registeredProvider = provider;
        return () => {};
      },
    },
    webServer: {
      register(options) {
        registration = options;
        return () => {};
      },
    },
    connection: { requestRejection: () => rejection },
  };

  const { apply, classifyChild, READ_ONLY_TOOLS } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  process.env.DSH_SIDE_DISCUSSION_TEST = '1';
  apply(ctx);
  equal(globalThis.__sideDiscussionTest.methods.length, 19, 'the API exposes exactly nineteen methods');
  assert(!globalThis.__sideDiscussionTest.methods.includes('handoff-status'), 'no handoff-status method was added');
  equal(registration.kind, 'prefix', 'route registers a prefix handler');
  equal(registration.path, PREFIX, 'route registers the documented prefix');
  const route = registration.handler;
  // The two host generations disagree about local continuable providers, so the
  // plugin must satisfy both: 0.2.x requires prepareContinuable(), 0.3 reads
  // `continuable` and never calls it.
  assert(registeredProvider !== undefined, 'the subagent provider registers');
  equal(registeredProvider.continuable, true, 'the provider declares the 0.3 continuable contract');
  assert(typeof registeredProvider.prepareContinuable === 'function', 'the provider keeps the 0.2 prepareContinuable contract');

  const call = async (options) => {
    const res = fakeResponse();
    await route(fakeRequest(options), res);
    const value = res.body === '' ? undefined : JSON.parse(res.body);
    return { status: res.statusCode, value, headers: res.headers };
  };

  // --- transport boundary -------------------------------------------------
  const get = await call({ method: 'GET', url: `${PREFIX}/save` });
  equal(get.status, 405, 'GET is rejected with 405');
  equal(get.value.error.code, 'method-error', 'GET carries method-error');
  equal(get.headers['cache-control'], 'no-store', 'error responses are not cached');
  equal(get.headers['content-type'], 'application/json; charset=utf-8', 'responses are JSON');

  const unknown = await call({ url: `${PREFIX}/nope`, body: {} });
  equal(unknown.status, 404, 'unknown method is a 404');
  equal(unknown.value.error.code, 'not-found', 'unknown method carries not-found');

  const emptyMethod = await call({ url: `${PREFIX}/`, body: {} });
  equal(emptyMethod.status, 404, 'empty method is a 404');

  const nested = await call({ url: `${PREFIX}/save/extra`, body: {} });
  equal(nested.status, 404, 'nested path is a 404');

  const traversal = await call({ url: `${PREFIX}/../save`, body: {} });
  equal(traversal.status, 404, 'a normalized traversal path is a 404');

  rejection = { code: 'forbidden' };
  const forbidden = await call({ url: `${PREFIX}/nope`, body: {} });
  equal(forbidden.status, 403, 'rejected requests are forbidden before routing');
  equal(forbidden.value.error.code, 'forbidden', 'forbidden carries its code');
  rejection = undefined;

  // --- connection admission and source fence ------------------------------
  rejection = 401;
  const unauthorized = await call({ url: `${PREFIX}/save`, body: {} });
  equal(unauthorized.status, 401, 'a 401 rejection is passed through');
  equal(unauthorized.value.error.code, 'unauthorized', '401 carries unauthorized');
  rejection = undefined;

  const savedConnection = ctx.connection;
  const crossSite = await call({ url: `${PREFIX}/save`, body: {}, headers: { 'sec-fetch-site': 'cross-site' } });
  equal(crossSite.status, 403, 'cross-site fetch metadata is rejected');
  const badOrigin = await call({ url: `${PREFIX}/save`, body: {}, headers: { origin: 'http://evil.example' } });
  equal(badOrigin.status, 403, 'a mismatched Origin is rejected');
  const nullOrigin = await call({ url: `${PREFIX}/save`, body: {}, headers: { origin: 'null' } });
  equal(nullOrigin.status, 403, 'a null Origin is rejected');
  const sameOrigin = await call({ url: `${PREFIX}/save`, body: {}, headers: { origin: 'http://127.0.0.1:8178' } });
  equal(sameOrigin.status, 400, 'a same-origin Origin reaches the handler');
  const noHeader = await call({ url: `${PREFIX}/save`, body: {}, headers: { 'x-dsh-side-discussion': undefined } });
  equal(noHeader.status, 403, 'the custom request header is required');
  const textType = await call({ url: `${PREFIX}/save`, body: {}, headers: { 'content-type': 'text/plain' } });
  equal(textType.status, 415, 'a non-JSON content type is 415');
  equal(textType.value.error.code, 'unsupported-media-type', '415 carries unsupported-media-type');

  ctx.connection = undefined;
  const localOnly = await call({ url: `${PREFIX}/save`, body: {} });
  equal(localOnly.status, 400, 'without a Connection service the local fence admits a same-origin JSON call');
  ctx.connection = savedConnection;

  const badJson = await call({ url: `${PREFIX}/save`, raw: '{' });
  equal(badJson.status, 400, 'invalid JSON is a 400');
  equal(badJson.value.error.code, 'bad-json', 'invalid JSON carries bad-json');

  const nullBody = await call({ url: `${PREFIX}/save`, raw: 'null' });
  equal(nullBody.status, 400, 'JSON null body is a 400');
  equal(nullBody.value.error.code, 'bad-request', 'null body carries bad-request');

  const tooLarge = await call({ url: `${PREFIX}/save`, tooLarge: true });
  equal(tooLarge.status, 413, 'body over 16 MiB is a 413');
  equal(tooLarge.value.error.code, 'too-large', 'oversized body carries too-large');

  // --- handler contract ---------------------------------------------------
  const missingField = await call({ url: `${PREFIX}/save`, body: {} });
  equal(missingField.status, 400, 'save without childSessionId is a 400');
  equal(missingField.value.error.code, 'bad-request', 'missing field carries bad-request');
  assert(
    missingField.value.error.message.includes('childSessionId'),
    'missing-field message names the field',
  );

  const noHistory = await call({
    url: `${PREFIX}/save`,
    body: { childSessionId: 'session-missing', parentSessionId: 'session-parent' },
  });
  equal(noHistory.status, 409, 'save without live, mirror, or stored log is a 409');
  equal(noHistory.value.error.code, 'child-unavailable', 'no-history save keeps child-unavailable');

  const emptyPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: 'session-child', parentSessionId: 'session-parent', text: '   ' },
  });
  equal(emptyPrompt.status, 400, 'an empty prompt is a 400');
  equal(emptyPrompt.value.error.code, 'empty-prompt', 'empty prompt carries empty-prompt');

  const noConfirm = await call({
    url: `${PREFIX}/handoff`,
    body: {
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      content: 'summary',
    },
  });
  equal(noConfirm.status, 400, 'handoff without confirmed is a 400');
  equal(noConfirm.value.error.code, 'confirmation-required', 'handoff requires confirmation');

  const badIntent = await call({
    url: `${PREFIX}/handoff`,
    body: {
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      content: 'summary',
      intent: 'bogus',
      confirmed: true,
    },
  });
  equal(badIntent.status, 400, 'unknown handoff intent is a 400');
  equal(badIntent.value.error.code, 'bad-intent', 'unknown intent carries bad-intent');
  assert(!JSON.stringify(badIntent.value).includes('bogus'), 'a bad intent is not echoed into the error');

  const confirmedPreview = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      dryRun: true,
      intent: 'inform',
      payload: { context: 'preview' },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(confirmedPreview.status, 400, 'a preview carrying confirmation is a 400');
  equal(confirmedPreview.value.error.code, 'bad-preview', 'a confirmed preview carries bad-preview');

  const unsupported = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 1,
      intent: 'inform',
      payload: { context: 'x' },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(unsupported.status, 400, 'an unsupported protocol version is a 400');
  equal(unsupported.value.error.code, 'unsupported-version', 'an unsupported version carries unsupported-version');

  const informEmpty = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      intent: 'inform',
      payload: { context: '   ' },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(informEmpty.status, 400, 'inform without context is a 400');
  equal(informEmpty.value.error.code, 'inform-needs-context', 'empty inform carries inform-needs-context');

  const askEmpty = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      intent: 'ask',
      payload: { context: 'x', question: ' ' },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(askEmpty.status, 400, 'ask without a question is a 400');
  equal(askEmpty.value.error.code, 'ask-needs-question', 'empty ask carries ask-needs-question');

  const delegateEmpty = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      intent: 'delegate',
      payload: { context: 'x', task: ' ', acceptance: [] },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(delegateEmpty.status, 400, 'delegate without a task is a 400');
  equal(delegateEmpty.value.error.code, 'delegate-needs-task', 'empty delegate carries delegate-needs-task');

  const oversizedContext = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      intent: 'inform',
      payload: { context: 'x'.repeat(200001) },
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(oversizedContext.status, 400, 'an oversized context is a 400');
  equal(oversizedContext.value.error.code, 'handoff-too-large', 'oversized context carries handoff-too-large');

  const deliveryRef = await call({
    url: `${PREFIX}/handoff`,
    body: {
      v: 2,
      intent: 'continue',
      payload: {},
      handoffRef: 'handoff-x',
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      confirmed: true,
    },
  });
  equal(deliveryRef.status, 400, 'handoffRef on a delivery is a 400');
  equal(deliveryRef.value.error.code, 'bad-payload', 'handoffRef on a delivery carries bad-payload');

  const parentGone = await call({
    url: `${PREFIX}/handoff`,
    body: {
      childSessionId: 'session-child',
      parentSessionId: 'session-parent',
      content: 'summary',
      intent: 'inform',
      confirmed: true,
    },
  });
  equal(parentGone.status, 409, 'handoff without a live parent is a 409');
  equal(parentGone.value.error.code, 'parent-unavailable', 'dead parent carries parent-unavailable');

  const routeWarnings = warnings.filter((line) => line.includes('side-discussion:'));
  assert(routeWarnings.length >= 4, 'handler failures are logged once by the route');

  // --- 2.3.4 read-only allowlist (root guard) -----------------------------
  assert(typeof rootGuard === 'function', 'apply installs the root tool guard');
  const sideAgent = {
    id: 'session-child',
    session: {
      id: 'session-child',
      header: { origin: 'subagent', parentSession: 'session-parent' },
      snapshotEvents: () => [{ type: 'subagent/descriptor', data: { provider: 'side-discussion' } }],
    },
  };
  const allow = (name) => rootGuard({ agent: sideAgent, name });
  assert(allow('read') === undefined, 'read stays allowed in a side chat');
  assert(allow('validate_dsh_ui') === undefined, 'validate_dsh_ui is allowed in a side chat');
  assert(allow('render_ui') === undefined, 'render_ui is allowed in a side chat');
  assert(typeof allow('write')?.reason === 'string', 'write is denied with a reason');
  assert(typeof allow('edit')?.reason === 'string', 'edit is denied with a reason');
  assert(typeof allow('bash')?.reason === 'string', 'bash is denied with a reason');
  assert(rootGuard({ agent: undefined, name: 'write' }) === undefined, 'main sessions are not guarded');
  const plainAgent = {
    id: 'session-main',
    session: {
      id: 'session-main',
      header: { origin: 'main', cwd: 'C:/work' },
      snapshotEvents: () => [],
    },
  };
  assert(
    rootGuard({ agent: plainAgent, name: 'write' }) === undefined,
    'non-side-chat agents are not guarded',
  );

  // --- 2.6 allowlist (S4) -------------------------------------------------
  equal(READ_ONLY_TOOLS.size, 20, 'the allowlist has 20 entries');
  for (const name of ['cordis_inspect_list', 'cordis_inspect_query', 'cordis_inspect_self', 'job_output']) {
    assert(!READ_ONLY_TOOLS.has(name), `${name} is removed from the allowlist`);
    assert(typeof allow(name)?.reason === 'string', `${name} is denied by the root guard`);
  }
  for (const name of ['read', 'web_fetch', 'read_image', 'session_search', 'render_ui']) {
    assert(READ_ONLY_TOOLS.has(name), `${name} stays allowed`);
  }

  // --- route ownership (2.5.2 hardening) ----------------------------------
  // The routes must only ever touch this plugin's own side chat of the named
  // parent. A main session id or another child must never be driven, stopped,
  // restricted, cloned, or nested. The gate runs before any Host service is
  // touched, so live fakes are enough to prove it.
  const liveAgents = new Map();
  services.set('agents', { get: (id) => liveAgents.get(id) });  const makeAgent = (id, header, options = {}) => {
    const events = options.events ?? [{ type: 'subagent/descriptor', data: { provider: 'side-discussion' } }];
    const agent = {
      id,
      session: {
        id,
        header,
        inheritedEventCount: options.inheritedEventCount,
        snapshotEvents: () => events.slice(),
        append: (type, data) => {
          if (options.appendThrows === true) throw new Error('append refused');
          const nextSeq = Math.max(options.inheritedEventCount ?? 0,
            events.reduce((max, event) => Math.max(max, event.seq ?? -1), -1) + 1);
          events.push({ type, data, seq: nextSeq });
        },
      },
      ctx: { on: () => () => {} },
      followups: [],
    };
    agent.followup = (message) => {
      agent.followups.push(message);
    };
    return agent;
  };
  const mainAgent = makeAgent('session-main-live', { origin: 'main', cwd: 'C:/work' });
  const foreignChild = makeAgent('session-foreign-child', {
    origin: 'subagent',
    parentSession: 'session-other-parent',
  });
  const ownChild = makeAgent('session-own-child', { origin: 'subagent', parentSession: 'session-parent' });
  liveAgents.set(mainAgent.id, mainAgent);
  liveAgents.set(foreignChild.id, foreignChild);
  liveAgents.set(ownChild.id, ownChild);

  const mainPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: mainAgent.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(mainPrompt.status, 403, 'prompt on a main session is a 403');
  equal(mainPrompt.value.error.code, 'not-a-side-chat', 'main-session prompt carries not-a-side-chat');
  equal(mainAgent.followups.length, 0, 'a rejected prompt never reaches the main agent');
  equal(mainAgent.options, undefined, 'a rejected prompt never restricts the main agent');

  const foreignPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: foreignChild.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(foreignPrompt.status, 403, 'prompt for a child of another parent is a 403');
  equal(foreignChild.followups.length, 0, 'a foreign child is never driven');

  const ownPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(ownPrompt.status, 200, "prompt for this plugin's own child is accepted");
  equal(ownChild.followups.length, 1, 'the own child receives exactly one prompt');

  const transcriptChild = makeAgent('session-transcript-child', {
    origin: 'subagent',
    parentSession: 'session-parent',
  }, {
    inheritedEventCount: 2,
    events: [
      { seq: 0, type: 'subagent/descriptor', data: { provider: 'side-discussion' } },
      { seq: 1, type: 'user/message', data: { content: [{ type: 'text', text: 'SEED' }], source: { kind: 'user' } } },
      { seq: 2, type: 'turn/start', data: { turn: 1 } },
      { seq: 3, type: 'user/message', data: { content: [{ type: 'text', text: 'Q' }], source: { kind: 'user' } } },
      { seq: 4, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'A' }] } } },
      { seq: 5, type: 'turn/end', data: { turn: 1 } },
    ],
  });
  liveAgents.set(transcriptChild.id, transcriptChild);

  const transcriptMain = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: mainAgent.id, parentSessionId: 'session-parent' },
  });
  equal(transcriptMain.status, 403, 'transcript on a main session is a 403');
  equal(transcriptMain.value.error.code, 'not-a-side-chat', 'main-session transcript carries not-a-side-chat');

  const transcriptForeign = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: foreignChild.id, parentSessionId: 'session-parent' },
  });
  equal(transcriptForeign.status, 403, 'transcript for a child of another parent is a 403');

  const transcriptOwn = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: transcriptChild.id, parentSessionId: 'session-parent' },
  });
  equal(transcriptOwn.status, 200, 'transcript for the own child returns 200');
  equal(transcriptOwn.value.turns.length, 1, 'transcript returns the own closed turn');
  equal(transcriptOwn.value.turns[0].user, 'Q', 'transcript returns the own user text');
  equal(transcriptOwn.value.cut, 2, 'transcript returns the inherited cut');

  const transcriptBadId = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: 'bad/id', parentSessionId: 'session-parent' },
  });
  equal(transcriptBadId.status, 400, 'transcript with an invalid child id is a 400');

  const transcriptNoHeader = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: transcriptChild.id, parentSessionId: 'session-parent' },
    headers: { 'x-dsh-side-discussion': undefined },
  });
  equal(transcriptNoHeader.status, 403, 'transcript requires the custom header');

  const transcriptCrossSite = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: transcriptChild.id, parentSessionId: 'session-parent' },
    headers: { 'sec-fetch-site': 'cross-site' },
  });
  equal(transcriptCrossSite.status, 403, 'transcript rejects cross-site metadata');

  const transcriptNonJson = await call({
    url: `${PREFIX}/transcript`,
    body: { childSessionId: transcriptChild.id, parentSessionId: 'session-parent' },
    headers: { 'content-type': 'text/plain' },
  });
  equal(transcriptNonJson.status, 415, 'transcript rejects a non-JSON content type');

  const mainEditable = await call({
    url: `${PREFIX}/set-editable`,
    body: {
      childSessionId: mainAgent.id,
      parentSessionId: 'session-parent',
      editable: true,
      confirmed: true,
    },
  });
  equal(mainEditable.status, 403, 'set-editable on a main session is a 403');
  equal(mainAgent.options, undefined, 'set-editable leaves the main agent untouched');

  const mainSave = await call({
    url: `${PREFIX}/save`,
    body: { childSessionId: mainAgent.id, parentSessionId: 'session-parent' },
  });
  equal(mainSave.status, 403, 'save on a main session is a 403');
  equal(mainSave.value.error.code, 'not-a-side-chat', 'main-session save carries not-a-side-chat');

  const nestedCreate = await call({
    url: `${PREFIX}/create`,
    body: { parentSessionId: ownChild.id },
  });
  equal(nestedCreate.status, 409, 'a side chat cannot open another side chat');
  equal(nestedCreate.value.error.code, 'nested-side-chat', 'nesting carries nested-side-chat');

  // --- identity classification and legacy repair (S2) --------------------
  const childHeader = { origin: 'subagent', parentSession: 'session-parent' };
  const descriptor = (seq, provider = 'side-discussion') => ({
    type: 'subagent/descriptor', seq, data: { provider, label: 'Old' },
  });
  equal(classifyChild(childHeader, [descriptor(3)], 3), 'ours-native',
    'a descriptor at the seed cut is native');
  equal(classifyChild(childHeader, [descriptor(1)], 5), 'ours-legacy',
    'a descriptor before the cut is legacy');
  equal(classifyChild(childHeader, [descriptor(1), { type: 'session/end-seed', seq: 10, data: { inherited: true } }], undefined), 'ours-legacy',
    'without a cut the last inherited marker is the boundary');
  equal(classifyChild(childHeader, [descriptor(1), { type: 'session/end-seed', seq: 10, data: {} }], undefined), 'ours-native',
    'a non-inherited restore tail is ignored');
  equal(classifyChild(childHeader, [descriptor(1, 'other')], 0), 'not-ours',
    'another provider descriptor is not ours');
  equal(classifyChild({ origin: 'main' }, [descriptor(1)], 0), 'not-ours',
    'a main session is never ours');

  const legacyEvents = [descriptor(1)];
  const legacyChild = makeAgent('session-legacy-live', childHeader, {
    events: legacyEvents,
    inheritedEventCount: 5,
  });
  liveAgents.set(legacyChild.id, legacyChild);
  const legacyPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: legacyChild.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(legacyPrompt.status, 200, 'a legacy thread is repaired on first use');
  equal(legacyEvents.length, 2, 'repair appends exactly one descriptor');
  equal(legacyEvents[1].type, 'subagent/descriptor', 'repair appends a descriptor event');
  equal(legacyChild.followups.length, 1, 'the repaired child receives the prompt');

  const brokenChild = makeAgent('session-broken-live', childHeader, {
    events: [descriptor(1)],
    inheritedEventCount: 5,
    appendThrows: true,
  });
  liveAgents.set(brokenChild.id, brokenChild);
  const brokenPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: brokenChild.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(brokenPrompt.status, 409, 'a legacy thread that cannot be repaired is a 409');
  equal(brokenPrompt.value.error.code, 'legacy-thread', 'the failure carries legacy-thread');
  equal(brokenChild.followups.length, 0, 'an unrepaired child is never prompted');

  // Cold legacy thread: resume from the durable log, then repair in place.
  const coldEvents = [descriptor(1)];
  const coldHeader = { origin: 'subagent', parentSession: 'session-parent', cwd: 'C:/work' };
  let coldDisposed = false;
  const coldAgent = {
    id: 'session-legacy-cold',
    session: {
      id: 'session-legacy-cold',
      header: coldHeader,
      inheritedEventCount: 5,
      snapshotEvents: () => coldEvents.slice(),
      append: (type, data) => {
        coldEvents.push({ type, data, seq: Math.max(5, coldEvents.length) });
      },
    },
    ctx: {
      tools: {
        definitions: () => [{ name: 'read' }],
        restrict: () => () => {},
        guard: () => () => {},
      },
      on: () => () => {},
    },
    inbox: { clear: () => {} },
    followups: [],
    followup(message) { this.followups.push(message); },
  };
  services.get('agents').resume = async () => ({
    agent: coldAgent,
    dispose: async () => { coldDisposed = true; },
  });
  services.set('sessionPersistence', {
    open: async (id) => {
      if (id !== coldAgent.id) throw new Error('no stored log');
      return {
        header: coldHeader,
        inheritedEventCount: 5,
        read: async () => ({ events: coldEvents.slice() }),
        close: async () => {},
      };
    },
  });
  const coldPrompt = await call({
    url: `${PREFIX}/prompt`,
    body: { childSessionId: coldAgent.id, parentSessionId: 'session-parent', text: 'hi' },
  });
  equal(coldPrompt.status, 200, 'a cold legacy thread is repaired after resume');
  equal(coldDisposed, false, 'the repaired cold child is not disposed');
  equal(coldEvents.filter((event) => event.type === 'subagent/descriptor').length, 2,
    'the cold repair appends one descriptor');
  equal(coldAgent.followups.length, 1, 'the repaired cold child receives the prompt');

  const stopNoParent = await call({ url: `${PREFIX}/stop`, body: { childSessionId: ownChild.id } });
  equal(stopNoParent.status, 400, 'stop requires a parent');
  const modelsNoParent = await call({ url: `${PREFIX}/models`, body: { childSessionId: ownChild.id } });
  equal(modelsNoParent.status, 400, 'models requires a parent');
  const permissionsNoParent = await call({ url: `${PREFIX}/permissions`, body: { childSessionId: ownChild.id } });
  equal(permissionsNoParent.status, 400, 'permissions requires a parent');

  const status = await call({
    url: `${PREFIX}/status`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent' },
  });
  equal(status.status, 200, 'status is reachable');
  equal(status.value.lifecycle, 'open', 'status reports the open lifecycle');
  equal(status.value.models.available, false, 'status reports models unavailable when no catalog service exists');
  services.set('modelController', { catalog: async () => ({ default: {}, groups: [] }) });
  const statusWithModelController = await call({
    url: `${PREFIX}/status`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent' },
  });
  equal(statusWithModelController.status, 200, 'status succeeds with modelController');
  equal(statusWithModelController.value.models.available, true, 'status detects 0.3/0.4 modelController catalog');
  services.delete('modelController');
  services.set('sessionController', { modelCatalog: async () => ({ default: {}, groups: [] }) });
  const statusWithLegacyCatalog = await call({
    url: `${PREFIX}/status`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent' },
  });
  equal(statusWithLegacyCatalog.value.models.available, true, 'status still detects legacy sessionController.modelCatalog');
  services.delete('sessionController');

  // Team task board tools must remain denied for side-chat agents even after
  // workspace editing is turned on, while non-side-chat agents stay untouched.
  const editableGranted = await call({
    url: `${PREFIX}/set-editable`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent', editable: true, confirmed: true },
  });
  equal(editableGranted.status, 200, 'set-editable succeeds for own child');
  equal(rootGuard({ agent: ownChild, name: 'write' }), undefined, 'write is allowed once side chat is editable');
  for (const teamTool of ['team_task_create', 'team_task_list', 'team_task_get', 'team_task_update']) {
    assert(typeof rootGuard({ agent: ownChild, name: teamTool })?.reason === 'string', `${teamTool} stays denied even when side chat is editable`);
    assert(rootGuard({ agent: plainAgent, name: teamTool }) === undefined, `${teamTool} stays untouched for non-side-chat agents`);
  }
  await call({
    url: `${PREFIX}/set-editable`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-parent', editable: false, confirmed: true },
  });

  const statusWrongParent = await call({
    url: `${PREFIX}/status`,
    body: { childSessionId: ownChild.id, parentSessionId: 'session-other' },
  });
  equal(statusWrongParent.status, 403, 'status rejects a wrong parent');
  const badPresence = await call({
    url: `${PREFIX}/presence`,
    body: { clientId: 'client-1', childSessionIds: 'not-an-array' },
  });
  equal(badPresence.status, 400, 'presence rejects a non-array child list');
  const presence = await call({
    url: `${PREFIX}/presence`,
    body: { clientId: 'client-1', childSessionIds: [ownChild.id] },
  });
  equal(presence.status, 200, 'presence accepts an open child');
  equal(presence.value.accepted, true, 'presence reports accepted');

  // --- attachment caps are checked before the child is touched (S6) -------
  const attachment = (data) => ({ kind: 'image', mediaType: 'image/png', data });
  const tooMany = await call({
    url: `${PREFIX}/prompt`,
    body: {
      childSessionId: 'session-unknown',
      parentSessionId: 'session-parent',
      text: '',
      attachments: Array.from({ length: 9 }, () => attachment('AAAA')),
    },
  });
  equal(tooMany.status, 400, 'nine attachments are rejected before the child is resolved');
  equal(tooMany.value.error.code, 'too-many-attachments', 'nine attachments carry too-many-attachments');
  const tooLargeItem = await call({
    url: `${PREFIX}/prompt`,
    body: {
      childSessionId: 'session-unknown',
      parentSessionId: 'session-parent',
      text: '',
      attachments: [attachment('A'.repeat(11184813))],
    },
  });
  equal(tooLargeItem.status, 400, 'one oversized attachment is rejected');
  equal(tooLargeItem.value.error.code, 'attachment-too-large', 'the oversized item carries attachment-too-large');
  const tooLargeTotal = await call({
    url: `${PREFIX}/prompt`,
    body: {
      childSessionId: 'session-unknown',
      parentSessionId: 'session-parent',
      text: '',
      attachments: [attachment('A'.repeat(7500000)), attachment('A'.repeat(7500000))],
    },
  });
  equal(tooLargeTotal.status, 400, 'an oversized total is rejected');
  equal(tooLargeTotal.value.error.code, 'attachments-too-large', 'the total carries attachments-too-large');

  // --- a real socket must still receive the 413 JSON ----------------------
  const server = http.createServer((req, res) => { void route(req, res); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const oversized = Buffer.alloc(16 * 1024 * 1024 + 4096, 0x20);
  const realResult = await new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: `${PREFIX}/save`,
      headers: {
        host: `127.0.0.1:${port}`,
        'content-type': 'application/json',
        'content-length': String(oversized.length),
        'x-dsh-side-discussion': '1',
      },
    }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    });
    request.on('error', reject);
    request.end(oversized);
  });
  server.close();
  equal(realResult.status, 413, 'a real socket receives 413 for an oversized body');
  equal(JSON.parse(realResult.body).error.code, 'too-large', 'the real 413 carries too-large');

  console.log('SMOKE OK (route boundary)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

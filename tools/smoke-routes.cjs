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
const path = require('node:path');
const { pathToFileURL } = require('node:url');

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

function fakeRequest({ method = 'POST', url = `${PREFIX}/save`, body, raw, tooLarge = false }) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = {};
  req.destroyed = false;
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
    subagents: { registerProvider: () => () => {} },
    webServer: {
      register(options) {
        registration = options;
        return () => {};
      },
    },
    connection: { requestRejection: () => rejection },
  };

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);
  equal(registration.kind, 'prefix', 'route registers a prefix handler');
  equal(registration.path, PREFIX, 'route registers the documented prefix');
  const route = registration.handler;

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

  // --- route ownership (2.5.2 hardening) ----------------------------------
  // The routes must only ever touch this plugin's own side chat of the named
  // parent. A main session id or another child must never be driven, stopped,
  // restricted, cloned, or nested. The gate runs before any Host service is
  // touched, so live fakes are enough to prove it.
  const liveAgents = new Map();
  services.set('agents', { get: (id) => liveAgents.get(id) });
  const makeAgent = (id, header) => {
    const agent = {
      id,
      session: {
        id,
        header,
        snapshotEvents: () => [{ type: 'subagent/descriptor', data: { provider: 'side-discussion' } }],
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

  console.log('SMOKE OK (route boundary)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

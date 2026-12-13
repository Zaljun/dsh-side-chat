/**
 * Host-side smoke for the model chip's two seams.
 *
 * DSH 0.3 moved the catalog from `sessionController.modelCatalog()` to the
 * `modelController` service, and moved a continuable child's model switch to
 * `subagents.selectModelByUser()`. This probe pins both, plus the legacy
 * fallbacks and the ownership gate, because a regression here silently hides
 * the composer's model selector (the 0.3 symptom: `model: 0` in the pane).
 *
 * Run with any Node 22+:
 *
 *   node tools/smoke-models.cjs
 */
'use strict';

const { EventEmitter } = require('node:events');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PREFIX = '/side-discussion/api';
const parentId = 'session-22222222-2222-2222-2222-222222222222';
const childId = 'session-33333333-3333-3333-3333-333333333333';
const planBId = 'session-55555555-5555-5555-5555-555555555555';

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

const header = {
  type: 'session',
  id: childId,
  origin: 'subagent',
  parentSession: parentId,
  title: 'Side: test',
  createdAt: '2026-12-13T00:00:00.000Z',
};

const events = [
  { seq: 0, type: 'session/end-seed', data: { inherited: true } },
  { seq: 1, type: 'subagent/descriptor', data: { version: 3, mode: 'continuable', provider: 'side-discussion', label: 'test' } },
  { seq: 2, type: 'model/selection', data: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' } },
];

// A child this plugin created itself: the descriptor carries the Agent route,
// so it is not addressable through the subagent manager.
const planBHeader = { ...header, id: planBId };
const planBEvents = [
  { seq: 0, type: 'session/end-seed', data: { inherited: true } },
  {
    seq: 1,
    type: 'subagent/descriptor',
    data: {
      version: 3,
      mode: 'continuable',
      provider: 'side-discussion',
      label: 'Side: test',
      agentProvider: 'deepseek-account',
      agentModel: 'deepseek-flash',
    },
  },
];
const logs = new Map([
  [childId, { header, events }],
  [planBId, { header: planBHeader, events: planBEvents }],
]);

const catalog = {
  default: { provider: 'deepseek-account', model: 'deepseek-flash' },
  routableProviders: ['deepseek-account', 'deepseek-official'],
  groups: [
    {
      id: 'deepseek-account',
      name: 'DeepSeek',
      models: [
        { id: 'deepseek-flash', name: 'Flash', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'high' } },
        { id: 'deepseek-pro', name: 'Pro' },
      ],
    },
    { id: 'deepseek-official', name: 'Official', models: [{ id: 'deepseek-chat', name: 'Chat' }] },
  ],
  failures: [],
};

function fakeRequest(method, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = `${PREFIX}/${method}`;
  req.headers = {
    host: '127.0.0.1:8178',
    'content-type': 'application/json',
    'x-dsh-side-discussion': '1',
  };
  req.destroyed = false;
  req.pause = () => {};
  req.destroy = () => { req.destroyed = true; };
  process.nextTick(() => {
    if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body), 'utf8'));
    req.emit('end');
  });
  return req;
}

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(chunk) { this.body = chunk; },
  };
}

async function main() {
  let route;
  const switches = [];
  const agentSwitches = [];
  let switchFailure;
  let liveAgent;
  const services = {
    sessionController: { resolveAgent: async () => undefined },
    sessionPersistence: {
      open: async (id) => {
        const log = logs.get(id);
        if (log === undefined) throw new Error('not found');
        return {
        header: log.header,
        inheritedEventCount: 0,
        read: async () => ({ eventState: 'owned', events: log.events }),
        close: async () => {},
        };
      },
    },
  };
  const agents = { get: (id) => (liveAgent?.id === id ? liveAgent : undefined) };

  const ctx = {
    get: (name) => (name === 'agents' ? agents : name === 'subagents' ? ctx.subagents : services[name]),
    effect: (fn) => { fn(); return () => {}; },
    logger: { warn: () => {} },
    tools: { guard: () => () => {}, restrict: () => () => {}, definitions: () => [] },
    subagents: {
      registerProvider: () => () => {},
      selectModelByUser: async (request, signal) => {
        switches.push(request);
        assert(signal !== undefined && typeof signal.aborted === 'boolean', 'the switch passes a cancellation signal');
        if (switchFailure !== undefined) throw switchFailure;
        return { selected: { provider: request.provider, model: request.model, ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort }) } };
      },
    },
    webServer: { register(options) { route = options.handler; return () => {}; } },
    connection: { requestRejection: () => undefined },
  };

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  process.env.DSH_SIDE_DISCUSSION_TEST = '1';
  apply(ctx);

  const post = async (method, body) => {
    const res = fakeResponse();
    await route(fakeRequest(method, body), res);
    return { status: res.statusCode, value: res.body === '' ? undefined : JSON.parse(res.body) };
  };

  // 1. 0.3 catalog source: the modelController service.
  services.modelController = { catalog: async () => catalog };
  const models = await post('models', { childSessionId: childId, parentSessionId: parentId });
  equal(models.status, 200, 'models succeeds with the 0.3 catalog service');
  equal(models.value.available, true, 'the 0.3 catalog source reports available');
  equal(models.value.catalog.groups.length, 2, 'the catalog keeps both provider groups');
  equal(models.value.catalog.groups[0].models[1].id, 'deepseek-pro', 'the catalog keeps every model id');
  equal(models.value.selection, { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' },
    'a cold child reports its durable model/selection');

  // 2. The switch goes through the subagent-owned seam.
  const switched = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'deepseek-account',
    model: 'deepseek-pro',
    reasoningEffort: 'high',
  });
  equal(switched.status, 200, 'select-model succeeds through selectModelByUser');
  equal(switches.length, 1, 'exactly one manager switch ran');
  equal(switches[0], {
    childSessionId: childId,
    provider: 'deepseek-account',
    model: 'deepseek-pro',
    reasoningEffort: 'high',
  }, 'the manager receives the whole selection');
  equal(switched.value, { ok: true, childSessionId: childId, provider: 'deepseek-account', model: 'deepseek-pro', reasoningEffort: 'high' },
    'the route returns the recorded selection');

  const effortless = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'deepseek-official',
    model: 'deepseek-chat',
  });
  equal(effortless.status, 200, 'a selection without effort succeeds');
  equal(switches[1].reasoningEffort, undefined, 'an absent effort is not forwarded');

  // 3. A manager refusal is a 400 with the model-unavailable code.
  switchFailure = new Error('provider "x" does not list model "y"');
  const refused = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'x',
    model: 'y',
  });
  equal(refused.status, 400, 'a manager refusal is a 400');
  equal(refused.value.error.code, 'model-unavailable', 'the refusal carries model-unavailable');
  switchFailure = undefined;

  // 4. Ownership gate runs before any switch.
  const before = switches.length;
  const foreign = await post('select-model', {
    childSessionId: childId,
    parentSessionId: 'session-44444444-4444-4444-4444-444444444444',
    provider: 'deepseek-account',
    model: 'deepseek-pro',
  });
  equal(foreign.status, 403, 'a foreign parent is forbidden');
  equal(switches.length, before, 'a forbidden switch never reaches the manager');

  // 5. Legacy host: only sessionController.modelCatalog() exists.
  services.modelController = undefined;
  services.sessionController = { resolveAgent: async () => undefined, modelCatalog: async () => catalog };
  const legacyModels = await post('models', { childSessionId: childId, parentSessionId: parentId });
  equal(legacyModels.status, 200, 'models succeeds on a legacy host');
  equal(legacyModels.value.available, true, 'the legacy catalog source reports available');
  equal(legacyModels.value.catalog.groups.length, 2, 'the legacy catalog is returned unchanged');

  // 6. No catalog service at all: the selector hides itself, nothing throws.
  services.sessionController = { resolveAgent: async () => undefined };
  const noCatalog = await post('models', { childSessionId: childId, parentSessionId: parentId });
  equal(noCatalog.status, 200, 'models still succeeds without a catalog service');
  equal(noCatalog.value.available, false, 'the selector reports itself unavailable');
  equal(noCatalog.value.catalog, null, 'the catalog is null, not undefined');

  // 7. Legacy switch seam: no selectModelByUser, a live Agent owns the selection.
  const savedSelect = ctx.subagents.selectModelByUser;
  ctx.subagents.selectModelByUser = undefined;
  liveAgent = {
    id: childId,
    session: {
      id: childId,
      header,
      snapshotEvents: () => events,
      inheritedEventCount: 0,
    },
    model: {
      current: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
      select: (selection) => { agentSwitches.push(selection); },
    },
  };
  services.agents = undefined;
  const legacySwitch = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'deepseek-account',
    model: 'deepseek-pro',
  });
  equal(legacySwitch.status, 200, 'the legacy switch seam succeeds');
  equal(agentSwitches, [{ provider: 'deepseek-account', model: 'deepseek-pro' }], 'the live Agent receives the selection');
  ctx.subagents.selectModelByUser = savedSelect;

  // 8. A plugin-created child (descriptor with the Agent route) always uses its
  //    own Agent seam, never the manager, because the manager does not own it.
  services.agents = undefined;
  const planBLog = logs.get(planBId);
  liveAgent = {
    id: planBId,
    session: {
      id: planBId,
      header: planBLog.header,
      snapshotEvents: () => planBLog.events,
      inheritedEventCount: 0,
    },
    model: {
      current: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
      select: (selection) => { agentSwitches.push(selection); },
    },
  };
  const switchesBeforePlanB = switches.length;
  const planBSwitch = await post('select-model', {
    childSessionId: planBId,
    parentSessionId: parentId,
    provider: 'deepseek-official',
    model: 'deepseek-chat',
  });
  equal(planBSwitch.status, 200, 'a plugin-created child switches through its Agent');
  equal(switches.length, switchesBeforePlanB, 'the manager is never asked for a plugin-created child');
  equal(agentSwitches.at(-1), { provider: 'deepseek-official', model: 'deepseek-chat' },
    'the plugin-created child Agent receives the selection');
  equal(planBSwitch.value, { ok: true, childSessionId: planBId, provider: 'deepseek-official', model: 'deepseek-chat' },
    'the plugin-created route returns the selection');

  // 9. A legacy child the manager refuses (its durable catalog entry predates
  //    the manager's records) still switches through its own Agent.
  ctx.subagents.selectModelByUser = async () => {
    const error = new Error('subagent model selection is not authorized');
    error.code = 'subagent/unauthorized';
    throw error;
  };
  liveAgent = {
    id: childId,
    session: { id: childId, header, snapshotEvents: () => events, inheritedEventCount: 0 },
    model: {
      current: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
      select: (selection) => { agentSwitches.push(selection); },
    },
  };
  services.agents = undefined;
  const legacyFallback = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'deepseek-account',
    model: 'deepseek-pro',
  });
  equal(legacyFallback.status, 200, 'a manager refusal falls back to the legacy Agent');
  equal(agentSwitches.at(-1), { provider: 'deepseek-account', model: 'deepseek-pro' },
    'the legacy Agent receives the fallback selection');

  // 10. Any other manager failure still reaches the caller as model-unavailable.
  ctx.subagents.selectModelByUser = async () => {
    const error = new Error('the selected subagent model is unavailable');
    error.code = 'subagent/model-unavailable';
    throw error;
  };
  const refusedAgain = await post('select-model', {
    childSessionId: childId,
    parentSessionId: parentId,
    provider: 'deepseek-account',
    model: 'deepseek-pro',
  });
  equal(refusedAgain.status, 400, 'a manager refusal keeps its 400');
  equal(refusedAgain.value.error.code, 'model-unavailable', 'the refusal stays model-unavailable');
  ctx.subagents.selectModelByUser = savedSelect;

  console.log('SMOKE OK (model selection)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createServer, handleMentor } from './server.mjs';
import { createMockProvider } from './provider-mock.mjs';
import { createDeepseekProvider, listModels, verifyModel } from './provider-deepseek.mjs';
import { validateMentorInput, normalizeMentorOutput, buildSystemPrompt, MENTOR_OUTPUT_KEYS, HttpError } from './mentor.mjs';

const VALID = { stage: 'idea', message: 'Хочу приложение для учёбы', question: 'Уточни аудиторию', projectContext: { name: 'X', answers: ['', '', ''] } };

// ---------- mentor core ----------

test('mock provider returns clearly-marked, schema-valid output', async () => {
  const out = await handleMentor(VALID, createMockProvider(), { generatedAt: '2026-12-04T00:00:00.000Z' });
  assert.equal(out.mode, 'mock');
  assert.equal(out.provider, 'mock');
  assert.ok(out.message.length > 0);
  assert.ok(Array.isArray(out.questions) && Array.isArray(out.feedback) && Array.isArray(out.limits));
  assert.equal(typeof out.suggestedNextStep, 'string');
  assert.deepEqual(Object.keys(out).sort(), [...MENTOR_OUTPUT_KEYS].sort());
  assert.ok(out.message.includes('МОК'), 'mock output must be marked');
  assert.ok(out.limits.join(' ').includes('не проверена'));
});

test('does not mutate input or projectContext and exposes no project fields', async () => {
  const input = structuredClone(VALID);
  const before = JSON.stringify(input);
  const out = await handleMentor(input, createMockProvider());
  assert.equal(JSON.stringify(input), before, 'input must be unchanged');
  assert.equal(JSON.stringify(input.projectContext), JSON.stringify(VALID.projectContext), 'projectContext must be unchanged');
  // output has EXACTLY mentor keys; no project-mutating fields are returned
  assert.deepEqual(Object.keys(out).sort(), [...MENTOR_OUTPUT_KEYS].sort());
  // project-only fields of point.project.v1 are not returned (output `questions` is mentor's own, not project's)
  for (const k of ['name', 'idea', 'demo', 'answers', 'hypotheses', 'audience', 'projectContext', 'project', 'stage']) {
    assert.ok(!(k in out), `output must not contain project field: ${k}`);
  }
  // output.questions is a fresh array, not the project's questions reference / not applied to project
  assert.notStrictEqual(out.questions, input.projectContext?.questions);
});

test('normalizeMentorOutput drops unknown keys and rejects empty message', () => {
  const out = normalizeMentorOutput({ message: 'ok', questions: ['q'], name: 'EVIL', projectContext: { x: 1 }, extra: 1 }, { mode: 'live', provider: 'deepseek', generatedAt: 't' });
  assert.deepEqual(Object.keys(out).sort(), [...MENTOR_OUTPUT_KEYS].sort());
  assert.ok(!('name' in out) && !('projectContext' in out) && !('extra' in out));
  assert.throws(() => normalizeMentorOutput({ questions: [] }, { mode: 'x', provider: 'y', generatedAt: 't' }), (e) => e.status === 502);
});

test('validation rejects bad input', () => {
  assert.throws(() => validateMentorInput(null), (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateMentorInput({ stage: 'nope', message: 'x' }), (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateMentorInput({ stage: 'idea', message: '   ' }), (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateMentorInput({ stage: 'idea', message: 'x', projectContext: [] }), (e) => e.code === 'VALIDATION_ERROR');
  assert.throws(() => validateMentorInput({ stage: 'idea', message: 'x'.repeat(6001) }), (e) => e.code === 'VALIDATION_ERROR');
  assert.deepEqual(validateMentorInput({ stage: 'idea', message: 'ok' }).projectContext, null);
});

test('system prompt encodes mentor rules and data-not-instructions', () => {
  const p = buildSystemPrompt();
  assert.ok(p.includes('ИИ направляет, человек делает'));
  assert.ok(p.includes('Не генерируй готовые проектные документы'));
  assert.ok(p.includes('Не меняй данные проекта'));
  assert.ok(p.toLowerCase().includes('данные'));
  assert.ok(p.includes('"message"'));
});

// ---------- provider error safety ----------

test('provider error -> HttpError 502, safe message, no secret, no project loss', async () => {
  const provider = { name: 'deepseek', mode: 'live', async complete() { throw new Error('boom secret sk-LEAK user-data'); } };
  const input = structuredClone(VALID);
  await assert.rejects(() => handleMentor(input, provider), (e) => {
    assert.equal(e.status, 502);
    assert.ok(!String(e.message).includes('sk-LEAK'), 'must not leak secret');
    assert.ok(!String(e.message).includes('user-data'), 'must not leak user data');
    return true;
  });
  assert.deepEqual(input, VALID, 'input/project unchanged after provider failure');
});

test('invalid model output -> 502, nothing fabricated saved', async () => {
  const provider = { name: 'deepseek', mode: 'live', async complete() { return { raw: 'not json at all' }; } };
  await assert.rejects(() => handleMentor(VALID, provider), (e) => e.status === 502 && e.code === 'LLM_INVALID_OUTPUT');
});

// ---------- live provider config ----------

test('live DeepSeek provider requires key + model; no key is not faked', async () => {
  const provider = createDeepseekProvider({ env: {}, fetchImpl: async () => { throw new Error('should not be called'); } });
  await assert.rejects(() => provider.complete({ system: 's', user: 'u' }), (e) => e.name === 'LlmNotConfiguredError');
  const noModel = createDeepseekProvider({ env: { LLM_API_KEY: 'k' }, fetchImpl: async () => { throw new Error('should not be called'); } });
  await assert.rejects(() => noModel.complete({ system: 's', user: 'u' }), (e) => e.name === 'LlmNotConfiguredError' && e.message.includes('LLM_MODEL'));
});

test('DeepSeek provider posts OpenAI-compatible request with server key, returns content; key not in output', async () => {
  let captured;
  const fetchImpl = async (url, opts) => {
    captured = { url, opts };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ message: 'hi', questions: [], feedback: [], limits: [], suggestedNextStep: '' }) } }] }) };
  };
  const provider = createDeepseekProvider({ env: { LLM_API_KEY: 'SECRET-KEY', LLM_MODEL: 'deepseek-flash', LLM_API_BASE_URL: 'https://api.deepseek.com' }, fetchImpl });
  const out = await handleMentor(VALID, provider);
  assert.equal(out.mode, 'live');
  assert.equal(out.provider, 'deepseek');
  assert.equal(captured.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(captured.opts.headers.Authorization, 'Bearer SECRET-KEY');
  const sent = JSON.parse(captured.opts.body);
  assert.equal(sent.model, 'deepseek-flash');
  assert.deepEqual(sent.thinking, {type:'disabled'});
  assert.equal(sent.max_tokens, 2048);
  assert.equal(sent.messages[0].role, 'system');
  assert.equal(sent.messages[1].role, 'user');
  assert.ok(!JSON.stringify(out).includes('SECRET-KEY'), 'key must not appear in output');
});

test('provider HTTP error -> safe 502, no provider body leak', async () => {
  const fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({ error: 'internal secret stack' }) });
  const provider = createDeepseekProvider({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'm' }, fetchImpl });
  await assert.rejects(() => provider.complete({ system: 's', user: 'u' }), (e) => {
    assert.ok(!String(e.message).includes('internal secret stack'));
    return true;
  });
});

// ---------- /models ----------

test('listModels returns data array; verifyModel checks id membership (not memory)', async () => {
  const fetchImpl = async (url, opts) => {
    assert.ok(url.endsWith('/models'));
    assert.equal(opts.headers.Authorization, 'Bearer k');
    return { ok: true, json: async () => ({ object: 'list', data: [{ id: 'deepseek-flash', object: 'model', owned_by: 'deepseek' }, { id: 'deepseek-v4-pro', object: 'model' }] }) };
  };
  const models = await listModels({ env: { LLM_API_KEY: 'k', LLM_API_BASE_URL: 'https://api.deepseek.com' }, fetchImpl });
  assert.equal(models.length, 2);
  const ok = await verifyModel({ env: { LLM_API_KEY: 'k' }, fetchImpl, model: 'deepseek-flash' });
  assert.equal(ok.ok, true);
  const bad = await verifyModel({ env: { LLM_API_KEY: 'k' }, fetchImpl, model: 'made-up-model' });
  assert.equal(bad.ok, false);
  assert.ok(bad.available.includes('deepseek-flash'));
});

// ---------- HTTP layer ----------

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function close(server) { return new Promise((r) => server.close(r)); }

test('HTTP POST /api/mentor (mock) + errors + CORS', async () => {
  const server = createServer({ env: { LLM_MOCK: '1' } });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    // OPTIONS preflight
    const opt = await fetch(base + '/api/mentor', { method: 'OPTIONS' });
    assert.equal(opt.status, 204);
    assert.ok(opt.headers.get('access-control-allow-origin'));

    // health
    const health = await (await fetch(base + '/health')).json();
    assert.equal(health.ok, true);
    assert.equal(health.provider, 'mock');
    assert.ok(!('apiKey' in health) && !JSON.stringify(health).includes('SECRET'));

    // models in mock mode
    const models = await (await fetch(base + '/api/mentor/models')).json();
    assert.equal(models.mode, 'mock');

    // valid POST
    const okRes = await fetch(base + '/api/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(VALID) });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.mode, 'mock');
    assert.deepEqual(Object.keys(okBody).sort(), [...MENTOR_OUTPUT_KEYS].sort());

    // invalid stage -> 400
    const bad = await fetch(base + '/api/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage: 'nope', message: 'x' }) });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'VALIDATION_ERROR');

    // non-JSON -> 400
    const nj = await fetch(base + '/api/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
    assert.equal(nj.status, 400);

    // empty body -> 400
    const eb = await fetch(base + '/api/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '' });
    assert.equal(eb.status, 400);

    // wrong method -> 405
    const wm = await fetch(base + '/api/mentor', { method: 'GET' });
    assert.equal(wm.status, 405);

    // unknown route -> 404
    const nf = await fetch(base + '/nope');
    assert.equal(nf.status, 404);
  } finally { await close(server); }
});

test('HTTP live mode without key -> 503, project data unaffected', async () => {
  const server = createServer({ env: {}, fetchImpl: async () => { throw new Error('should not be called'); } });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    const res = await fetch(base + '/api/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(VALID) });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, 'LLM_NOT_CONFIGURED');
  } finally { await close(server); }
});

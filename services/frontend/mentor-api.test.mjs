import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askMentor, mentorApiBase, DEFAULT_MENTOR_API } from './mentor-api.mjs';

test('posts to /api/mentor, returns reply, does not mutate payload, sends no key', async () => {
  let captured;
  const payload = { stage: 'idea', message: 'hi', projectContext: { name: 'X', answers: ['', '', ''] } };
  const before = JSON.stringify(payload);
  const fetchImpl = async (url, opts) => { captured = { url, opts }; return { ok: true, status: 200, json: async () => ({ mode: 'mock', provider: 'mock', message: 'ok', questions: [], feedback: [], limits: [], suggestedNextStep: '' }) }; };
  const out = await askMentor(payload, { apiBase: 'http://127.0.0.1:4177', fetchImpl });
  assert.equal(captured.url, 'http://127.0.0.1:4177/api/mentor');
  assert.equal(captured.opts.method, 'POST');
  assert.equal(captured.opts.headers['Content-Type'], 'application/json');
  assert.equal(JSON.stringify(payload), before, 'payload not mutated');
  assert.ok(!('Authorization' in captured.opts.headers), 'no key from client');
  assert.ok(!captured.opts.body.includes('LLM_API_KEY'));
  assert.equal(out.message, 'ok');
});

test('network error -> clear message, nothing fabricated', async () => {
  await assert.rejects(() => askMentor({ stage: 'idea', message: 'x' }, { apiBase: 'http://x', fetchImpl: async () => { throw new Error('down'); } }), (e) => e.kind === 'network' && e.message.includes('не потеряны'));
});

test('http error -> status + server message, no fake success', async () => {
  const fetchImpl = async () => ({ ok: false, status: 502, json: async () => ({ error: { code: 'LLM_PROVIDER_ERROR', message: 'Сбой провайдера модели.' } }) });
  await assert.rejects(() => askMentor({ stage: 'idea', message: 'x' }, { apiBase: 'http://x', fetchImpl }), (e) => e.kind === 'http' && e.status === 502 && e.message.includes('Сбой'));
});

test('apiBase resolution + trailing slash trim + default', () => {
  assert.equal(mentorApiBase({ POINT_MENTOR_API: 'http://h:1/' }), 'http://h:1');
  assert.equal(mentorApiBase({}), DEFAULT_MENTOR_API);
});

// INTEGRATION: mentor-llm
// Minimal Node.js 24 + node:http backend. Single responsibility: POST /api/mentor.
// LLM key stays server-side (process.env.LLM_API_KEY); never sent to client; never logged.
// Does NOT modify project data, does NOT execute tasks, does NOT generate artifacts.

import http from 'node:http';
import { pathToFileURL } from 'node:url';

import { buildSystemPrompt, buildUserPrompt, validateMentorInput, normalizeMentorOutput, extractJson, HttpError, LIMITS } from './mentor.mjs';
import { createDeepseekProvider, listModels, LlmNotConfiguredError, LlmProviderError } from './provider-deepseek.mjs';
import { createMockProvider } from './provider-mock.mjs';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

function isMock(env = process.env) {
  return env.LLM_MOCK === '1' || env.LLM_MOCK === 'true' || env.MENTOR_MOCK === '1' || env.MENTOR_MOCK === 'true';
}

export function selectProvider(env = process.env, fetchImpl = globalThis.fetch) {
  if (isMock(env)) return createMockProvider();
  return createDeepseekProvider({ env, fetchImpl });
}

export async function handleMentor(input, provider, { generatedAt = new Date().toISOString(), env = process.env } = {}) {
  const validated = validateMentorInput(input); // never mutates input
  const system = buildSystemPrompt(env);
  const user = buildUserPrompt(validated);

  let raw;
  try {
    const out = await provider.complete({ system, user });
    raw = typeof out === 'string' ? out : out.raw;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof LlmNotConfiguredError) throw new HttpError(503, 'LLM_NOT_CONFIGURED', err.message);
    // Safe message; no provider body, no secret, no user data. Project is not modified.
    throw new HttpError(502, 'LLM_PROVIDER_ERROR', err instanceof LlmProviderError ? err.message : 'Сбой провайдера модели.');
  }

  const parsed = extractJson(raw); // throws HttpError 502 on invalid output
  return normalizeMentorOutput(parsed, { mode: provider.mode, provider: provider.name, generatedAt, env });
}

function corsHeaders(env = process.env) {
  return {
    'Access-Control-Allow-Origin': env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
  };
}

function send(res, status, payload, env) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { ...JSON_HEADERS, ...corsHeaders(env) });
  res.end(body);
}

function sendError(res, err, env) {
  if (err instanceof HttpError) {
    return send(res, err.status, { error: { code: err.code, message: err.message, fields: err.fields || {} } }, env);
  }
  return send(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера.', fields: {} } }, env);
}

function readBody(req, limit = LIMITS.bodyBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', `Тело запроса больше ${limit} байт.`)); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(new HttpError(400, 'VALIDATION_ERROR', 'Ошибка чтения тела запроса.')));
  });
}

export function createServer({ env = process.env, fetchImpl = globalThis.fetch, provider } = {}) {
  const app = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');

    // CORS preflight
    if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders(env)); res.end(); return; }

    try {
      // GET /health
      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, {
          ok: true,
          provider: isMock(env) ? 'mock' : 'deepseek',
          mode: isMock(env) ? 'mock' : 'live',
          modelConfigured: Boolean(env.LLM_MODEL),
          keyConfigured: Boolean(env.LLM_API_KEY), // presence only; value never exposed
          baseUrl: (env.LLM_API_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
        }, env);
      }

      // GET /api/mentor/models — proxy DeepSeek GET /models to verify available ids (not from memory)
      if (req.method === 'GET' && url.pathname === '/api/mentor/models') {
        if (isMock(env)) return send(res, 200, { provider: 'mock', mode: 'mock', models: [], note: 'Мок-провайдер; /models недоступен.' }, env);
        const models = await listModels({ env, fetchImpl });
        return send(res, 200, { provider: 'deepseek', models: models.map((m) => ({ id: m.id, object: m.object, owned_by: m.owned_by, name: m.name })).filter((m) => m.id) }, env);
      }

      // POST /api/mentor
      if (url.pathname === '/api/mentor') {
        if (req.method !== 'POST') return send(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Используйте POST.', fields: {} } }, env);

        const rawBody = await readBody(req);
        let body;
        try { body = rawBody ? JSON.parse(rawBody) : null; }
        catch { throw new HttpError(400, 'VALIDATION_ERROR', 'Некорректный JSON в теле запроса.'); }

        const activeProvider = provider || selectProvider(env, fetchImpl);
        const result = await handleMentor(body, activeProvider, {env});
        return send(res, 200, result, env);
      }

      return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Маршрут не найден.', fields: {} } }, env);
    } catch (err) {
      if (err instanceof LlmNotConfiguredError) return sendError(res, new HttpError(503, 'LLM_NOT_CONFIGURED', err.message), env);
      if (err instanceof LlmProviderError) return sendError(res, new HttpError(502, 'LLM_PROVIDER_ERROR', err.message), env);
      return sendError(res, err, env);
    }
  });
  return app;
}

export function startServer({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const port = Number(env.PORT || 4177);
  const host = env.HOST || '127.0.0.1';
  const server = createServer({ env, fetchImpl });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

// Run directly: `node services/backend/server.mjs`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const server = await startServer({ env });
  const { address, port } = server.address();
  const provider = isMock(env) ? 'mock (LLM_MOCK=1)' : 'deepseek';
  console.log(`mentor-llm listening on http://${address}:${port}`);
  console.log(`provider=${provider} model=${env.LLM_MODEL || '(unset)'} key=${env.LLM_API_KEY ? 'set' : 'unset'}`);
  console.log('POST /api/mentor  ·  GET /health  ·  GET /api/mentor/models  (key read from server env only)');
}

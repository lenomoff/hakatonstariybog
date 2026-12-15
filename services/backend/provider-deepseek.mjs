// Real DeepSeek provider. Secret stays server-side; never logged; never returned.
// OpenAI-compatible Chat Completions. Model ID comes from env LLM_MODEL and must
// match an id returned by GET /models (verify with list-models.mjs); not hardcoded.

const DEFAULT_BASE_URL = 'https://api.deepseek.com';

export function deepseekConfig(env = process.env) {
  return {
    apiKey: env.LLM_API_KEY || '',
    baseUrl: (env.LLM_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: env.LLM_MODEL || '',
  };
}

export class LlmNotConfiguredError extends Error {
  constructor(message) { super(message); this.name = 'LlmNotConfiguredError'; }
}

export class LlmProviderError extends Error {
  constructor(message) { super(message); this.name = 'LlmProviderError'; }
}

// GET /models — authoritative list of available model IDs. Requires a server key.
// Returns array of { id, object, owned_by, name?, ... }. Key never exposed.
export async function listModels({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const { apiKey, baseUrl } = deepseekConfig(env);
  if (!apiKey) throw new LlmNotConfiguredError('LLM_API_KEY не задан на сервере.');
  if (typeof fetchImpl !== 'function') throw new LlmProviderError('fetch недоступен.');
  let res;
  try {
    res = await fetchImpl(baseUrl + '/models', { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new LlmProviderError('Не удалось связаться с провайдером модели.');
  }
  if (!res.ok) throw new LlmProviderError(`Провайдер модели ответил ${res.status}.`);
  let data;
  try { data = await res.json(); } catch { throw new LlmProviderError('Некорректный ответ /models.'); }
  return Array.isArray(data?.data) ? data.data : [];
}

export async function verifyModel({ env = process.env, fetchImpl = globalThis.fetch, model } = {}) {
  const wanted = model ?? deepseekConfig(env).model;
  if (!wanted) return { ok: false, reason: 'LLM_MODEL не задан.', model: '', available: [] };
  const models = await listModels({ env, fetchImpl });
  const ids = models.map((m) => m && m.id).filter(Boolean);
  return { ok: ids.includes(wanted), reason: ids.includes(wanted) ? '' : 'Модель не найдена в /models.', model: wanted, available: ids };
}

export function createDeepseekProvider({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return {
    name: 'deepseek',
    mode: 'live',
    async complete({ system, user }) {
      const { apiKey, baseUrl, model } = deepseekConfig(env);
      if (!apiKey) throw new LlmNotConfiguredError('LLM_API_KEY не задан на сервере (или включите LLM_MOCK=1 для мока).');
      if (!model) throw new LlmNotConfiguredError('LLM_MODEL не задан. Проверьте доступный id через GET /models (list-models.mjs).');
      if (typeof fetchImpl !== 'function') throw new LlmProviderError('fetch недоступен.');

      // Short mentor replies use non-thinking mode so reasoning cannot consume the JSON budget.
      const body = {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        thinking: { type: 'disabled' },
        max_tokens: Number(env.LLM_MAX_TOKENS || 2048),
      };

      let res;
      try {
        res = await fetchImpl(baseUrl + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60000),
        });
      } catch {
        throw new LlmProviderError('Не удалось связаться с провайдером модели.');
      }
      if (!res.ok) throw new LlmProviderError(`Провайдер модели ответил ${res.status}.`);
      let data;
      try { data = await res.json(); } catch { throw new LlmProviderError('Некорректный ответ провайдера.'); }
      const content = data?.choices?.[0]?.message?.content;
      if (data?.choices?.[0]?.finish_reason === 'length') throw new LlmProviderError('Ответ модели обрезан. Попробуйте задать более короткий вопрос.');
      if (typeof content !== 'string' || !content.trim()) throw new LlmProviderError('Провайдер не вернул текст сообщения. Повторите запрос.');
      return { raw: content };
    },
  };
}

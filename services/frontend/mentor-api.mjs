// Frontend client for POST /api/mentor. Pure; fetch injectable for tests.
// Sends project data as DATA; never mutates project; never sends any LLM key (key is server-side only).
import { authHeaders } from './project-api.mjs';

export const DEFAULT_MENTOR_API = '';

export function mentorApiBase(env) {
  const e = env ?? (typeof window !== 'undefined' ? window : globalThis);
  return (e?.POINT_MENTOR_API || DEFAULT_MENTOR_API).replace(/\/+$/, '');
}

export async function askMentor(payload, { apiBase, fetchImpl, signal } = {}) {
  const base = (apiBase ?? mentorApiBase()).replace(/\/+$/, '');
  const impl = fetchImpl || globalThis.fetch;
  if (typeof impl !== 'function') throw new Error('fetch недоступен в этом браузере.');

  let res;
  try {
    res = await impl(base + '/api/mentor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(typeof localStorage !== 'undefined' ? authHeaders() : {}) },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    const e = new Error('Не удалось связаться с сервером наставника. Текст и данные проекта не потеряны.');
    e.cause = err;
    e.kind = 'network';
    throw e;
  }

  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }

  if (!res.ok) {
    const message = data?.error?.message || `Ошибка сервера наставника (${res.status}).`;
    const e = new Error(message);
    e.status = res.status;
    e.data = data;
    e.kind = 'http';
    throw e;
  }
  return data; // mentor reply only; caller must NOT write it back into project fields
}

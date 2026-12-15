// INTEGRATION: integrated-demo — one origin for frontend, storage and mentor.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createMentorServer } from './server.mjs';
import {handleTeamAssistant} from './team-assistant.mjs';

const frontend = path.resolve(fileURLToPath(new URL('../frontend/', import.meta.url)));
const types = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.mjs':'text/javascript', '.svg':'image/svg+xml', '.png':'image/png', '.webmanifest':'application/manifest+json' };

export function createAppServer({env = process.env, storageUrl = 'http://127.0.0.1:4181', fetchImpl = fetch, provider} = {}) {
  const mentor = createMentorServer({env, fetchImpl, provider});
  function json(res, code, body) {
    res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(body));
  }
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/health') {
        const storage = await fetchImpl(storageUrl + '/health', {signal: AbortSignal.timeout(3000)});
        const mock = ['1','true'].includes(env.LLM_MOCK) || ['1','true'].includes(env.MENTOR_MOCK);
        return json(res, storage.ok ? 200 : 503, {ok:storage.ok, storage:storage.ok ? 'connected' : 'unavailable', mentor:mock ? 'mock' : env.LLM_API_KEY && env.LLM_MODEL ? 'live' : 'unconfigured'});
      }
      if (url.pathname.startsWith('/api/storage/')) {
        const upstream = http.request(storageUrl + url.pathname.slice('/api/storage'.length) + url.search, {
          method:req.method, headers:{...req.headers, host:new URL(storageUrl).host},
        }, reply => {res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);});
        upstream.on('error', () => {if (!res.headersSent) json(res, 502, {error:{message:'База недоступна. Ваш текст остаётся в форме.'}}); else res.destroy();});
        req.on('aborted', () => upstream.destroy());
        req.pipe(upstream);
        return;
      }
      if (url.pathname === '/api/team-assistant') return handleTeamAssistant(req,res,{env,storageUrl,fetchImpl,provider});
      if (url.pathname === '/api/mentor' || url.pathname === '/api/mentor/models') {
        const auth = await fetchImpl(storageUrl + '/me', {headers:{Authorization:req.headers.authorization || ''}, signal:AbortSignal.timeout(5000)});
        if (!auth.ok) return json(res, auth.status === 401 ? 401 : 503, {error:{message:'Войдите в аккаунт для диалога с наставником.'}});
        return mentor.emit('request', req, res);
      }
      if (!['GET','HEAD'].includes(req.method)) return json(res, 405, {error:{message:'Метод не поддерживается.'}});
      const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const filename = path.resolve(frontend, '.' + relative);
      if (!filename.startsWith(frontend + path.sep) || !types[path.extname(filename)]) return json(res, 404, {error:{message:'Не найдено.'}});
      const body = await readFile(filename);
      res.writeHead(200, {'Content-Type':types[path.extname(filename)] + (path.extname(filename)==='.png'?'':'; charset=utf-8'), 'Cache-Control':'no-cache'});
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (!res.headersSent) json(res, error.code === 'ENOENT' ? 404 : 503, {error:{message:'Сервис временно недоступен. Повторите попытку.'}});
      else res.destroy();
    }
  });
}

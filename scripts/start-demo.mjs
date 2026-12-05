// INTEGRATION: integrated-demo — node scripts/start-demo.mjs [--mock]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import net from 'node:net';
import {networkInterfaces} from 'node:os';
import { createAppServer } from '../services/backend/app-server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
// INTEGRATION: amvera-deploy — production ignores local dotenv, persists DATA_DIR.
const production = process.env.APP_ENV === 'production' || process.argv.includes('--production');
if (!production && existsSync('.env')) process.loadEnvFile('.env');
if (process.argv.includes('--mock')) process.env.LLM_MOCK = '1';
const dataDir=path.resolve(process.env.DATA_DIR || path.join(root,'data'));
process.env.DATA_DIR=dataDir;
mkdirSync(dataDir, {recursive:true});
if (!process.env.AUTH_SECRET) {
  const filename = path.join(dataDir,'auth-secret');
  if (!existsSync(filename)) {try{writeFileSync(filename, randomBytes(48).toString('hex'), {mode:0o600,flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}}
  process.env.AUTH_SECRET = readFileSync(filename, 'utf8').trim();
}
const port = Number(production ? process.env.PORT || process.env.POINT_PORT || 8080 : process.env.POINT_PORT || 4182);
const storagePort = Number(process.env.STORAGE_PORT || 4181);
const host = production || process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
if(!Number.isInteger(port)||port<1||port>65535||!Number.isInteger(storagePort)||storagePort<1||storagePort>65535||port===storagePort)throw Error('Некорректные порты приложения и хранилища.');
async function checkPort(port) {
  const probe = net.createServer();
  await new Promise((resolve,reject) => probe.once('error',reject).listen(port,'127.0.0.1',resolve));
  await new Promise(resolve => probe.close(resolve));
}
await checkPort(port);
await checkPort(storagePort);
const python = process.env.PYTHON || path.join(root,'.venv',process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(python)) throw Error('Сначала создайте .venv и установите services/backend/requirements.txt; см. RUN-DEMO.md');
const storage = spawn(python, ['-m','uvicorn','main:app','--host','127.0.0.1','--port',String(storagePort),'--no-access-log'], {
  cwd:path.join(root,'services/backend'), env:process.env, stdio:['ignore','inherit','inherit'], windowsHide:true,
});
let stopping = false;
const app = createAppServer({storageUrl:`http://127.0.0.1:${storagePort}`});
function stop(code=0) {if(stopping)return; stopping=true; app.close(); storage.kill(); process.exitCode=code;if(process.connected)process.disconnect();setTimeout(()=>{app.closeAllConnections();if(storage.exitCode===null)storage.kill('SIGKILL');},5000).unref();}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
// Used by the cross-platform supervisor smoke; normal deployment uses SIGTERM.
process.on('message', message => {if(message==='shutdown')stop();});
storage.on('error', () => {console.error('Не удалось запустить Python backend.'); stop(1);});
storage.on('exit', () => {if (!stopping) {console.error('Python backend остановлен.'); stop(1);}});
try {
  let ready = false;
  for(let i=0;i<100 && !stopping;i++) {
    try {const response=await fetch(`http://127.0.0.1:${storagePort}/health`,{signal:AbortSignal.timeout(500)}); if(response.ok){ready=true;break;}} catch {}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  if (!ready) throw Error('База не запустилась. Проверьте сообщение Python выше.');
  await new Promise((resolve,reject)=>app.once('error',reject).listen(port,host,resolve));
  console.log(`point. http://127.0.0.1:${port}/ — storage connected, mentor ${process.env.LLM_MOCK === '1' ? 'MOCK' : 'LIVE (requires provider verification)'}`);
  if(host==='0.0.0.0')for(const list of Object.values(networkInterfaces()))for(const ip of list||[])if(ip.family==='IPv4'&&!ip.internal)console.log(`Команда в локальной сети: http://${ip.address}:${port}/`);
} catch(error) {console.error(error.message);stop(1);}

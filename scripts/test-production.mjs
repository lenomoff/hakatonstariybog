// INTEGRATION: amvera-deploy — portable runtime smoke, no Docker claim, disposable data.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import net from 'node:net';
const root=path.resolve(import.meta.dirname,'..');
const dir=await mkdtemp(path.join(tmpdir(),'arcanum-prod-'));
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const port=s.address().port;await new Promise(r=>s.close(r));return port;}
const port=await freePort(),storagePort=await freePort();
const env={...process.env,APP_ENV:'production',DATA_DIR:dir,PORT:String(port),STORAGE_PORT:String(storagePort),PYTHON:path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python'),LLM_API_KEY:'',LLM_MODEL:'',LLM_MOCK:'0',MENTOR_MOCK:'0',DATABASE_URL:'',AUTH_SECRET:''};
let child;
async function start(){child=spawn(process.execPath,['scripts/start-demo.mjs','--production'],{cwd:root,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});let exited=false;child.once('exit',()=>exited=true);for(let i=0;i<100;i++){if(exited)throw Error('Production launcher exited');try{const r=await fetch(`http://127.0.0.1:${port}/health`);if(r.ok){assert.equal((await r.json()).mentor,'unconfigured');return;}}catch{}await new Promise(r=>setTimeout(r,150));}throw Error('Production startup timeout');}
async function stop(){if(!child||child.exitCode!==null)return;const done=new Promise(r=>child.once('exit',r));child.send('shutdown');await done;}
let token;
async function api(route,body,method){const response=await fetch(`http://127.0.0.1:${port}/api/storage`+route,{method:method||(body?'POST':'GET'),headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json'},body:body===undefined?undefined:body instanceof URLSearchParams?body:JSON.stringify(body)});assert.equal(response.status,200,route+' '+response.status);return response.json();}
try{
 await start();await api('/register',{name:'Production QA',username:'prod_qa',password:'DisposableTest!26'});token=(await api('/token',new URLSearchParams({username:'prod_qa',password:'DisposableTest!26'}))).access_token;
 const project=await api('/projects/',{title:'Persist after restart'});
 await api(`/projects/${project.id}/board/operations`,{operations:[{operation_id:'production-note',element_id:'note',kind:'put',expected_version:0,element:{type:'note',x:10,y:20,text:'Stored on persistent volume',color:'blue'}}]});
 const secret=await readFile(path.join(dir,'auth-secret'),'utf8');await stop();await start();
 assert.equal(await readFile(path.join(dir,'auth-secret'),'utf8'),secret);
 assert.equal((await api('/me')).username,'prod_qa','JWT survives restart');
 const state=await api(`/projects/${project.id}/collaboration/state`);assert.equal(state.board[0].element.text,'Stored on persistent volume');
 assert.equal((await fetch(`http://127.0.0.1:${port}/.env`)).status,404);
 console.log(JSON.stringify({ok:true,checks:['production without local dotenv','PORT','persistent DATA_DIR','stable JWT secret and account','board after restart','secret route denied','graceful shutdown']}));
}finally{await stop();assert.equal(path.dirname(path.resolve(dir)),path.resolve(tmpdir()));assert(path.basename(dir).startsWith('arcanum-prod-'));await rm(dir,{recursive:true,force:true});}

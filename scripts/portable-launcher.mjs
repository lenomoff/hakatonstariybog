// INTEGRATION: portable-demo — bundled Windows runtimes, no global installation.
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import net from 'node:net';
const root=path.dirname(fileURLToPath(import.meta.url));
const appRoot=path.join(root,'app');
process.chdir(appRoot);
const config=path.join(root,'.env');
if(existsSync(config)) process.loadEnvFile(config);
const noPrompt=process.argv.includes('--no-prompt');
async function maskedKey(){
  if(!process.stdin.isTTY) return '';
  console.log('Ключ DeepSeek (ввод скрыт). Enter — запустить без ИИ:');
  process.stdin.setRawMode(true);process.stdin.resume();process.stdin.setEncoding('utf8');
  return new Promise(resolve=>{let key='';const onData=chunk=>{for(const char of chunk){
    if(char==='\u0003'){process.stdin.setRawMode(false);process.exit(0);}
    if(char==='\r'||char==='\n'){process.stdin.off('data',onData);process.stdin.setRawMode(false);process.stdin.pause();console.log();resolve(key.trim());return;}
    if(char==='\u007f'||char==='\b')key=key.slice(0,-1);else if(char.charCodeAt(0)>=32)key+=char;
  }};process.stdin.on('data',onData);});
}
if(!process.env.LLM_API_KEY && !noPrompt){
  const key=await maskedKey();
  if(key){
    if(!/^[-A-Za-z0-9_]+$/.test(key))throw Error('Неверный формат ключа. Запустите ещё раз.');
    process.env.LLM_API_KEY=key;
    process.env.LLM_MODEL ||= 'deepseek-flash';
    process.env.LLM_API_BASE_URL ||= 'https://api.deepseek.com';
    writeFileSync(config,`LLM_API_KEY=${key}\nLLM_MODEL=${process.env.LLM_MODEL}\nLLM_API_BASE_URL=${process.env.LLM_API_BASE_URL}\n`,{mode:0o600});
    console.log('Ключ сохранён локально. Не пересылайте эту распакованную папку с .env.');
  }
}
mkdirSync('data',{recursive:true});
const secret=path.join(appRoot,'data','auth-secret');
if(!existsSync(secret))writeFileSync(secret,randomBytes(48).toString('hex'),{mode:0o600});
process.env.AUTH_SECRET=readFileSync(secret,'utf8').trim();
async function available(start,excluded=[]){for(let port=start;port<start+100;port++){
  if(excluded.includes(port))continue;
  const probe=net.createServer();
  try{await new Promise((ok,fail)=>probe.once('error',fail).listen(port,'127.0.0.1',ok));await new Promise(ok=>probe.close(ok));return port;}catch{probe.close();}
}throw Error('Нет свободного локального порта.');}
const storagePort=await available(Number(process.env.STORAGE_PORT||4181));
const port=await available(Number(process.env.POINT_PORT||4182),[storagePort]);
const python=path.join(root,'runtime','python','python.exe');
const child=spawn(python,['-m','uvicorn','main:app','--host','127.0.0.1','--port',String(storagePort),'--no-access-log'],{cwd:path.join(appRoot,'services','backend'),env:process.env,stdio:['ignore','inherit','inherit'],windowsHide:true});
const {createAppServer}=await import(pathToFileURL(path.join(appRoot,'services','backend','app-server.mjs')));
const server=createAppServer({storageUrl:`http://127.0.0.1:${storagePort}`});
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;server.closeAllConnections();server.close();child.kill();process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());process.on('exit',()=>child.kill());
child.on('error',()=>{console.error('Не удалось запустить встроенный Python. Полностью распакуйте ZIP.');stop(1);});
child.on('exit',()=>{if(!stopping){console.error('Сервер базы остановлен.');stop(1);}});
try{
  let ready=false;
  for(let i=0;i<100&&!stopping;i++){
    try{if((await fetch(`http://127.0.0.1:${storagePort}/health`,{signal:AbortSignal.timeout(500)})).ok){ready=true;break;}}catch{}
    await new Promise(ok=>setTimeout(ok,200));
  }
  if(!ready)throw Error('База не запустилась. См. сообщение выше.');
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  const url=`http://127.0.0.1:${port}/`;
  console.log(`\nARCANUM: ${url}\nОкно должно оставаться открытым. Остановка: Ctrl+C.\nНаставник: ${process.env.LLM_API_KEY?'DeepSeek (требуется интернет)':'без ключа — доступны формы и база'}`);
  if(!process.argv.includes('--no-browser'))execFile('cmd.exe',['/d','/c','start','',url],{windowsHide:true},()=>{});
}catch(error){console.error(error.message);stop(1);}

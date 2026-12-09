import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createAppServer} from './app-server.mjs';
import {createMockProvider} from './provider-mock.mjs';

test('all entry pages expose install icons; manifest and real PNG sizes are served correctly',async t=>{
 const app=createAppServer();await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>{app.closeAllConnections();app.close();});
 const base=`http://127.0.0.1:${app.address().port}`;
 const r=await fetch(base+'/manifest.webmanifest');assert.equal(r.status,200);assert.ok(r.headers.get('content-type').startsWith('application/manifest+json'));
 const manifest=await r.json();assert.equal(manifest.name,'ARCANUM');assert.equal(manifest.start_url,'/personal.html');
 for(const size of [180,192,512]){
  const image=await fetch(`${base}/assets/icons/arcanum-${size}.png`);assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');
  const bytes=Buffer.from(await image.arrayBuffer());assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);
 }
 for(const route of ['index','workspace','create-project','describe-idea','research-plan','canvas','personal','meeting','settings']){
  const html=await(await fetch(`${base}/${route}.html`)).text();assert.ok(html.includes('rel="manifest"'),route);assert.ok(html.includes('rel="apple-touch-icon"'),route);assert.ok(!html.includes('href="data:,"'));
 }
});

test('one origin serves only frontend, forwards auth, and protects mentor',async t=>{
  const storage=http.createServer((req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(req.url==='/health')return res.end('{"ok":true}');
    if(req.headers.authorization!=='Bearer test-user'){res.writeHead(401);return res.end('{}');}
    res.end('{"id":1}');
  });
  await new Promise(resolve=>storage.listen(0,'127.0.0.1',resolve));
  const app=createAppServer({env:{LLM_MOCK:'1'},storageUrl:`http://127.0.0.1:${storage.address().port}`,provider:createMockProvider()});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>{app.closeAllConnections();app.close();storage.closeAllConnections();storage.close();});
  const base=`http://127.0.0.1:${app.address().port}`;
  assert.equal((await fetch(base+'/')).status,200);
  for(const path of ['/.env','/services/backend/auth.py','/../.env','/%2e%2e%2f.env']) assert.equal((await fetch(base+path)).status,404,path);
  assert.equal((await fetch(base+'/api/mentor',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
  const auth={Authorization:'Bearer test-user'};
  assert.equal((await fetch(base+'/api/storage/me',{headers:auth})).status,200);
  const reply=await fetch(base+'/api/mentor',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({stage:'idea',message:'Как уточнить проблему?'})});
  assert.equal(reply.status,200);assert.equal((await reply.json()).mode,'mock');
  assert.equal((await (await fetch(base+'/health')).json()).storage,'connected');
});

test('health does not advertise a live mentor without server configuration',async t=>{
  for(const [env,expected] of [[{},'unconfigured'],[{LLM_API_KEY:'local-test'},'unconfigured'],[{LLM_API_KEY:'local-test',LLM_MODEL:'test-model'},'live'],[{LLM_MOCK:'true'},'mock']]){
    const app=createAppServer({env,fetchImpl:async()=>new Response('{}',{status:200})});
    await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
    try {assert.equal((await(await fetch(`http://127.0.0.1:${app.address().port}/health`)).json()).mentor,expected);}
    finally {app.closeAllConnections();await new Promise(resolve=>app.close(resolve));}
  }
});

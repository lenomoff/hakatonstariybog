import test from 'node:test';
import assert from 'node:assert/strict';
import {storageRequest} from './project-api.mjs';
test('storage preserves status and safe server message for expired/forbidden voice sessions',async()=>{
 const originalFetch=globalThis.fetch,originalStorage=globalThis.localStorage;
 globalThis.localStorage={getItem:()=>null};
 try{for(const status of [401,403,410]){
  globalThis.fetch=async()=>new Response(JSON.stringify({detail:'Разговор завершён. Подключитесь снова.'}),{status,headers:{'Content-Type':'application/json'}});
  await assert.rejects(storageRequest('/projects/1/voice/qa'),error=>error.status===status&&error.message==='Разговор завершён. Подключитесь снова.');
 }}finally{globalThis.fetch=originalFetch;if(originalStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=originalStorage;}
});

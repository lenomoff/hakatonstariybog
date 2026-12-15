import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSystemPrompt, MENTOR_RULES, normalizeMentorOutput} from './mentor.mjs';
import {handleMentor} from './server.mjs';
import {createAppServer} from './app-server.mjs';

const meta={mode:'live',provider:'fixture',generatedAt:'test'};
const long={message:'Первая законченная мысль. '.repeat(20),questions:['Как проверить? '.repeat(30),'2','3','4'],feedback:['Нужен источник. '.repeat(30),'2','3'],limits:['Не подтверждено интервью.'],suggestedNextStep:'Сравните данные. '.repeat(30)};

test('concise prompts preserve language, rules, and explicit opt-out',()=>{
  for(const flag of ['0','1']) {
    const p=buildSystemPrompt({MENTOR_CONCISE:flag});
    assert.ok(p.includes('на языке пользователя'));
    for(const rule of MENTOR_RULES)assert.ok(p.includes(rule));
    assert.equal(p.includes('Краткий режим:'),flag==='1');
  }
  assert.ok(buildSystemPrompt({}).includes('Краткий режим:'));
});

test('mentor normalizes before compacting; opt-out, limits and input survive',()=>{
  const input={...long,questions:[long.questions[0],{},42,'4']};const before=JSON.stringify(input);
  const out=normalizeMentorOutput(input,{...meta,env:{MENTOR_CONCISE:'1'}});
  assert.ok(Array.from(out.message).length<=200);assert.equal(out.questions.length,3);assert.equal(out.feedback.length,2);
  assert.ok(out.questions.every(x=>typeof x==='string'&&Array.from(x).length<=180));
  assert.ok(out.suggestedNextStep.length<=200);assert.equal(out.fullReply.message,long.message.trim());assert.deepEqual(out.fullReply.questions,input.questions.map(x=>typeof x==='string'?x:String(x)));assert.equal(out.fullReply.suggestedNextStep,long.suggestedNextStep);assert.deepEqual(out.limits,long.limits);assert.equal(JSON.stringify(input),before);
  assert.equal(normalizeMentorOutput(input,{...meta,env:{MENTOR_CONCISE:'0'}}).message,long.message.trim());
  assert.throws(()=>normalizeMentorOutput({...long,questions:'invalid'},{...meta,env:{}}),e=>e.code==='LLM_INVALID_OUTPUT');
});

test('mentor request passes the same explicit environment to prompt and response',async()=>{
  for(const flag of ['0','1']) {
    let system;
    const provider={mode:'live',name:'fixture',complete:async p=>{system=p.system;return {raw:JSON.stringify(long)};}};
    const out=await handleMentor({stage:'idea',message:'Как уточнить проблему?'},provider,{env:{MENTOR_CONCISE:flag}});
    assert.equal(system.includes('Краткий режим:'),flag==='1');
    assert.equal(out.message.length<=200,flag==='1');
  }
});

test('personal, assignment, meeting and drawing routes coach concisely without truncating board data',async t=>{
  for(const flag of ['0','1']) {
    const env={MENTOR_CONCISE:flag};let prompt;const writes=[];
    const diagram={nodes:Array.from({length:12},(_,i)=>({id:`n${i}`,label:'Обсудить этап '+i})),edges:Array.from({length:11},(_,i)=>({from:`n${i}`,to:`n${i+1}`}))};
    const fetchImpl=async(url,options={})=>{
      assert.equal(options.headers.Authorization,'Bearer fixture');
      if(options.method==='POST'){writes.push(url);return Response.json({id:1});}
      if(url.includes('collaboration/state'))return Response.json({me:2,can_manage:true,members:[{user_id:2,role:'design'}],tasks:[],messages:[],board:[],roles:[]});
      if(url.endsWith('/workspace'))return Response.json({name:'Тест'});
      return Response.json([]);
    };
    const provider={mode:'live',name:'fixture',complete:async p=>{prompt=p;return {raw:JSON.stringify({...long,diagram,assignment:{user_id:2,reason:'Роль подходит'}})};}};
    const app=createAppServer({env,fetchImpl,provider});await new Promise(r=>app.listen(0,'127.0.0.1',r));
    t.after(()=>{app.closeAllConnections();app.close();});
    for(const intent of ['personal','assignment','meeting','diagram']) {
      const r=await fetch(`http://127.0.0.1:${app.address().port}/api/team-assistant`,{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({projectId:1,intent,message:'Помоги разобраться'})});
      assert.equal(r.status,200);const out=await r.json();
      assert.equal(prompt.system.includes('Краткий режим:'),flag==='1');assert.ok(prompt.system.includes('на языке пользователя'));
      assert.equal(out.message.length<=200,flag==='1');assert.deepEqual(out.limits,long.limits);
      if(intent==='diagram')assert.deepEqual(out.diagram,diagram);else assert.equal(out.diagram,undefined);
      if(intent==='assignment')assert.equal(out.assignment.user_id,2);else assert.equal(out.assignment,undefined);
    }
    assert.equal(writes.length,4);assert.ok(writes.every(x=>x.endsWith('/assistant-history')));
  }
});

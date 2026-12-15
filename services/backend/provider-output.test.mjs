import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeepseekProvider} from './provider-deepseek.mjs';
import {handleMentor} from './server.mjs';

test('blank and truncated provider output fail safely, without partial success',async()=>{
  for(const choice of [{finish_reason:'length',message:{content:'{"message":"partial'}},{finish_reason:'stop',message:{content:'  '}}]) {
    const provider=createDeepseekProvider({env:{LLM_API_KEY:'fake-test-key',LLM_MODEL:'test'},fetchImpl:async()=>({ok:true,json:async()=>({choices:[choice]})})});
    await assert.rejects(()=>handleMentor({stage:'idea',message:'Вопрос'},provider),error=>error.status===502&&error.code==='LLM_PROVIDER_ERROR'&&!error.message.includes('fake-test-key'));
  }
});

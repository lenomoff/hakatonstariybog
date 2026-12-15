// CLI: verify available model IDs from DeepSeek GET /models. NOT chosen from memory.
// Key read from server env LLM_API_KEY; never printed.
// Usage: LLM_API_KEY=... node services/backend/list-models.mjs   (PowerShell: $env:LLM_API_KEY=...; node ...)
import { listModels, verifyModel, deepseekConfig } from './provider-deepseek.mjs';

const { baseUrl, model } = deepseekConfig(process.env);

try {
  const models = await listModels({ env: process.env });
  const ids = models.map((m) => m.id).filter(Boolean);
  console.log(`GET ${baseUrl}/models -> ${models.length} model(s):`);
  for (const id of ids) console.log('  - ' + id);
  if (model) {
    const check = await verifyModel({ env: process.env, model });
    console.log(`\nLLM_MODEL="${model}" -> ${check.ok ? 'FOUND in /models' : 'NOT FOUND'} (${check.reason || 'ok'})`);
    if (!check.ok) process.exitCode = 2;
  } else {
    console.log('\nLLM_MODEL is unset. Set LLM_MODEL to one of the ids above.');
  }
} catch (err) {
  console.error('Cannot list models:', err.message);
  console.error('Set LLM_API_KEY in server environment (do not commit it). Key value is not printed.');
  process.exitCode = 1;
}

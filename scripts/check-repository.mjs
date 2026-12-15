import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const required = ['docs', 'llm-wiki', 'openspec', 'reference', 'rules', 'scripts',
  'services', '.env.example', '.gitignore', 'AGENTS.md', 'README.md',
  'docker-compose.yml', 'opencode.json'];
for (const path of required) assert.ok(existsSync(join(root, path)), `Missing ${path}`);

const config = JSON.parse(readFileSync(join(root, 'opencode.json'), 'utf8'));
assert.equal(config.$schema, 'https://opencode.ai/config.json');
assert.ok(Array.isArray(config.instructions), 'OpenCode instructions must be an array');

// Archive links retain their original historical context and are intentionally excluded.
function markdownFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (['.git', 'archive', 'legacy-prototype', 'node_modules', '.venv', '.integration-sources', 'output', 'github-upload'].includes(entry.name)) return [];
    return entry.isDirectory() ? markdownFiles(path) : entry.name.endsWith('.md') ? [path] : [];
  });
}
const files = markdownFiles(root);
for (const file of files) {
  const content = readFileSync(file, 'utf8');
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) continue;
    const path = decodeURIComponent(target.split('#')[0]);
    assert.ok(existsSync(resolve(dirname(file), path)), `Broken link in ${file}: ${target}`);
  }
}

const environment = readFileSync(join(root, '.env.example'), 'utf8');
assert.match(environment, /^LLM_API_KEY=$/m, 'Example API key must be empty');
console.log(`Repository scaffold OK: ${required.length} entries, ${files.length} Markdown files.`);
console.log('Application runtime and Docker services are not implemented or verified by this check.');

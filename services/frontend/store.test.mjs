import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore, newProject } from './store.mjs';

function memoryStorage() {
  const values = new Map();
  return { get length() { return values.size; }, key: i => [...values.keys()][i], getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

test('a project and research fields survive a new storage adapter', async () => {
  const storage = memoryStorage();
  const saved = await createLocalStore(storage).save({ ...newProject(' Исследование ', 'one'), idea: 'Проблема поиска', hypothesis: 'Нужно проверить', questions: 'Расскажите о последнем случае' });
  const reopened = await createLocalStore(storage).load(saved.id);
  assert.equal(reopened.name, 'Исследование');
  assert.equal(reopened.questions, 'Расскажите о последнем случае');
  assert.equal(reopened.revision, 1);
  assert.equal((await createLocalStore(storage).list()).length, 1);
});

test('a stale version cannot overwrite a more recent save', async () => {
  const store = createLocalStore(memoryStorage());
  const first = await store.save(newProject('Проект', 'one'));
  await store.save({ ...first, idea: 'Новая идея' });
  await assert.rejects(store.save({ ...first, idea: 'Старая идея' }), /другой вкладке/);
  assert.equal((await store.load('one')).idea, 'Новая идея');
});

test('quota errors do not advance the revision or replace the saved project', async () => {
  const storage = memoryStorage();
  const store = createLocalStore(storage);
  const first = await store.save(newProject('Проект', 'one'));
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceeded'); };
  await assert.rejects(store.save({ ...first, idea: 'Не сохранится' }), /QuotaExceeded/);
  storage.setItem = setItem;
  assert.deepEqual(await store.load('one'), first);
});

test('a missing saved version is not silently recreated', async () => {
  const storage = memoryStorage();
  const store = createLocalStore(storage);
  const first = await store.save(newProject('Проект', 'one'));
  storage.removeItem('pdlc.workspace.v1.one');
  await assert.rejects(store.save(first), /исчезла/);
});

test('corrupted records are reported instead of replaced', async () => {
  const storage = memoryStorage();
  storage.setItem('pdlc.workspace.v1.one', '{invalid');
  const store = createLocalStore(storage);
  await assert.rejects(store.load('one'));
  await assert.rejects(store.save(newProject('Проект', 'one')));
  assert.equal(storage.getItem('pdlc.workspace.v1.one'), '{invalid');
});

test('invalid field types and empty names cannot be persisted', async () => {
  const store = createLocalStore(memoryStorage());
  await assert.rejects(store.save(newProject('   ', 'one')), /название/);
  await assert.rejects(store.save({ ...newProject('Проект', 'one'), questions: null }), /повреждён/);
  await assert.rejects(store.load('missing'), /не найден/);
});

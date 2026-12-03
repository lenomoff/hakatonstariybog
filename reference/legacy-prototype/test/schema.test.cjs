const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

const schema = readFileSync(join(__dirname, '..', 'db', 'schema.sql'), 'utf8');

function createDb(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec(schema);
  db.exec(`
    INSERT INTO projects(id, name) VALUES ('a', 'Team A'), ('b', 'Team B');
    INSERT INTO members VALUES ('a', 'alice', 'Alice', 'lead'), ('b', 'bob', 'Bob', 'lead');
    INSERT INTO research_sources(project_id, id, title, body)
      VALUES ('a', 'source-a', 'Interview A', 'Needs visible progress'),
             ('b', 'source-b', 'Interview B', 'Needs clear goals');
    INSERT INTO findings VALUES ('a', 'finding-a', 'Progress is unclear', 'hypothesis');
    INSERT INTO artifacts VALUES ('a', 'canvas-a', 'canvas');
    INSERT INTO artifact_versions(project_id, artifact_id, revision, content_json, author_id)
      VALUES ('a', 'canvas-a', 1, '{}', 'alice');
    INSERT INTO stories(project_id, id, activity, title) VALUES ('a', 'story-a', 'Plan', 'See progress');
    INSERT INTO sprints(project_id, id, goal, starts_on, ends_on)
      VALUES ('a', 'sprint-a', 'Validate progress view', '2026-12-01', '2026-12-07');
    INSERT INTO tasks(project_id, id, story_id, sprint_id, title, executor_kind)
      VALUES ('a', 'task-a', 'story-a', 'sprint-a', 'Prepare test cases', 'agent');
  `);
  return db;
}

test('links research, story, sprint, agent result and retro within a project', () => {
  const db = createDb();
  try {
    db.exec(`
      INSERT INTO finding_evidence VALUES ('a', 'finding-a', 'source-a', 'Needs visible progress');
      INSERT INTO story_findings VALUES ('a', 'story-a', 'finding-a');
      INSERT INTO agent_runs(project_id, id, task_id, requested_by, request_key, status, result)
        VALUES ('a', 'run-a', 'task-a', 'alice', 'request-a', 'succeeded', 'Check empty and completed states');
      INSERT INTO ceremonies(project_id, id, sprint_id, kind, notes)
        VALUES ('a', 'retro-a', 'sprint-a', 'retro', 'Test cases need review');
    `);
    assert.equal(db.prepare(`SELECT count(*) AS total FROM tasks t
      JOIN story_findings sf ON sf.project_id=t.project_id AND sf.story_id=t.story_id
      JOIN finding_evidence fe ON fe.project_id=sf.project_id AND fe.finding_id=sf.finding_id
      JOIN agent_runs r ON r.project_id=t.project_id AND r.task_id=t.id
      JOIN ceremonies c ON c.project_id=t.project_id AND c.sprint_id=t.sprint_id`).get().total, 1);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});

test('rejects cross-project sources, authors, assignees and agent requesters', () => {
  const db = createDb();
  try {
    for (const sql of [
      `INSERT INTO finding_evidence VALUES ('a', 'finding-a', 'source-b', 'Needs clear goals')`,
      `INSERT INTO artifact_versions VALUES ('a', 'canvas-a', 2, '{}', 'bob', CURRENT_TIMESTAMP)`,
      `UPDATE tasks SET executor_kind='human', assignee_id='bob' WHERE project_id='a'`,
      `INSERT INTO agent_runs(project_id,id,task_id,requested_by,request_key)
        VALUES ('a','run-b','task-a','bob','request-b')`,
    ]) assert.throws(() => db.exec(sql), /FOREIGN KEY constraint failed/);
  } finally { db.close(); }
});

test('rejects invalid artifacts, repeated request keys and empty successful runs', () => {
  const db = createDb();
  try {
    assert.throws(() => db.exec(`INSERT INTO artifact_versions VALUES
      ('a','canvas-a',2,'not json','alice',CURRENT_TIMESTAMP)`));
    assert.throws(() => db.exec(`INSERT INTO artifact_versions VALUES
      ('a','canvas-a',2,'[]','alice',CURRENT_TIMESTAMP)`), /CHECK constraint failed/);
    db.exec(`INSERT INTO coach_proposals(project_id,id,artifact_id,base_revision,content_json,rationale,request_key)
      VALUES ('a','proposal-a','canvas-a',1,'{}','Review audience','request-a')`);
    assert.throws(() => db.exec(`INSERT INTO coach_proposals(project_id,id,artifact_id,base_revision,content_json,rationale,request_key)
      VALUES ('a','proposal-b','canvas-a',1,'{}','Review audience','request-a')`), /UNIQUE constraint failed/);
    assert.throws(() => db.exec(`INSERT INTO agent_runs(project_id,id,task_id,requested_by,request_key,status)
      VALUES ('a','run-a','task-a','alice','request-a','succeeded')`), /CHECK constraint failed/);
    assert.equal(db.prepare('SELECT count(*) AS total FROM artifact_versions').get().total, 1);
  } finally { db.close(); }
});

test('persists a project and artifacts after closing and reopening the database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'pdlc-schema-'));
  const path = join(directory, 'test.sqlite');
  try {
    createDb(path).close();
    const reopened = new DatabaseSync(path);
    try {
      assert.equal(reopened.prepare(`SELECT name FROM projects WHERE id='a'`).get().name, 'Team A');
      assert.equal(reopened.prepare(`SELECT revision FROM artifact_versions WHERE project_id='a'`).get().revision, 1);
    } finally { reopened.close(); }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

PRAGMA foreign_keys = ON;

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  problem TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Composite keys keep references inside one project. Access control belongs in the API.
CREATE TABLE members (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 100),
  role TEXT NOT NULL CHECK (role IN ('lead', 'member', 'mentor')),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE research_sources (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  body TEXT NOT NULL CHECK (length(trim(body)) > 0),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, id)
);

CREATE TABLE findings (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  statement TEXT NOT NULL CHECK (length(trim(statement)) > 0),
  status TEXT NOT NULL DEFAULT 'hypothesis' CHECK (status IN ('hypothesis', 'supported', 'rejected')),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE finding_evidence (
  project_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  excerpt TEXT NOT NULL CHECK (length(trim(excerpt)) > 0),
  PRIMARY KEY (project_id, finding_id, source_id, excerpt),
  FOREIGN KEY (project_id, finding_id) REFERENCES findings(project_id, id),
  FOREIGN KEY (project_id, source_id) REFERENCES research_sources(project_id, id)
);

CREATE TABLE artifacts (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('idea_ikr', 'research_plan', 'smarter', 'canvas', 'story_map')),
  PRIMARY KEY (project_id, id),
  UNIQUE (project_id, kind)
);

-- Append versions; latest revision is selected with MAX(revision).
CREATE TABLE artifact_versions (
  project_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, artifact_id, revision),
  FOREIGN KEY (project_id, artifact_id) REFERENCES artifacts(project_id, id),
  FOREIGN KEY (project_id, author_id) REFERENCES members(project_id, id)
);

CREATE TABLE coach_proposals (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  rationale TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'stale')),
  request_key TEXT NOT NULL,
  PRIMARY KEY (project_id, id),
  UNIQUE (project_id, request_key),
  FOREIGN KEY (project_id, artifact_id, base_revision)
    REFERENCES artifact_versions(project_id, artifact_id, revision)
);

CREATE TABLE stories (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  activity TEXT NOT NULL CHECK (length(trim(activity)) > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  acceptance TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority >= 0),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE story_findings (
  project_id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  PRIMARY KEY (project_id, story_id, finding_id),
  FOREIGN KEY (project_id, story_id) REFERENCES stories(project_id, id),
  FOREIGN KEY (project_id, finding_id) REFERENCES findings(project_id, id)
);

CREATE TABLE sprints (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  goal TEXT NOT NULL CHECK (length(trim(goal)) > 0),
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL CHECK (ends_on >= starts_on),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'completed')),
  PRIMARY KEY (project_id, id)
);

CREATE TABLE tasks (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  sprint_id TEXT,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'review', 'done')),
  executor_kind TEXT NOT NULL DEFAULT 'human' CHECK (executor_kind IN ('human', 'agent')),
  assignee_id TEXT,
  PRIMARY KEY (project_id, id),
  CHECK (executor_kind != 'agent' OR assignee_id IS NULL),
  FOREIGN KEY (project_id, story_id) REFERENCES stories(project_id, id),
  FOREIGN KEY (project_id, sprint_id) REFERENCES sprints(project_id, id),
  FOREIGN KEY (project_id, assignee_id) REFERENCES members(project_id, id)
);

CREATE TABLE agent_runs (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  request_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  result TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, id),
  UNIQUE (project_id, request_key),
  CHECK (status != 'succeeded' OR length(trim(coalesce(result, ''))) > 0),
  CHECK (status != 'failed' OR length(trim(coalesce(error, ''))) > 0),
  FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id),
  FOREIGN KEY (project_id, requested_by) REFERENCES members(project_id, id)
);

CREATE TABLE ceremonies (
  project_id TEXT NOT NULL,
  id TEXT NOT NULL,
  sprint_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('daily', 'demo', 'retro')),
  notes TEXT NOT NULL CHECK (length(trim(notes)) > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, id),
  FOREIGN KEY (project_id, sprint_id) REFERENCES sprints(project_id, id)
);

CREATE INDEX task_sprint ON tasks(project_id, sprint_id, status);
CREATE INDEX agent_task ON agent_runs(project_id, task_id);
CREATE INDEX story_priority ON stories(project_id, priority);

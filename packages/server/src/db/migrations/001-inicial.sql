CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  root_path TEXT NOT NULL UNIQUE,
  overview TEXT NOT NULL,
  scale TEXT NOT NULL,
  rules TEXT NOT NULL,
  track TEXT NOT NULL,
  main_branch TEXT NOT NULL,
  hide_tool_in_artifacts INTEGER NOT NULL,
  branch_pattern_epic TEXT NOT NULL,
  branch_pattern_bug TEXT NOT NULL,
  commit_pattern TEXT NOT NULL,
  pr_standard TEXT NOT NULL,
  bug_requires_code INTEGER NOT NULL
);

CREATE TABLE counters (
  company_id TEXT NOT NULL REFERENCES companies (id),
  kind TEXT NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (company_id, kind)
);

CREATE TABLE epics (
  company_id TEXT NOT NULL REFERENCES companies (id),
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  code TEXT,
  objective TEXT NOT NULL,
  track TEXT NOT NULL,
  phase TEXT NOT NULL,
  phase_state TEXT NOT NULL,
  round INTEGER NOT NULL,
  verdict TEXT,
  verification_focus TEXT,
  branch_heads TEXT NOT NULL,
  deploy_window TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  PRIMARY KEY (company_id, key)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies (id),
  cwd TEXT NOT NULL,
  epic_key TEXT,
  role TEXT NOT NULL,
  started_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  ended_at TEXT,
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key)
);
CREATE INDEX sessions_open ON sessions (company_id, ended_at);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  company_id TEXT NOT NULL,
  key TEXT NOT NULL,
  epic_key TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  code TEXT,
  targets TEXT NOT NULL,
  criticality TEXT NOT NULL,
  priority INTEGER,
  status TEXT NOT NULL,
  sort_order REAL NOT NULL,
  blocked_reason TEXT,
  owner_session_id TEXT REFERENCES sessions (id),
  delivered_by_session_id TEXT REFERENCES sessions (id),
  delivery_note TEXT,
  is_final_validation INTEGER NOT NULL,
  version INTEGER NOT NULL,
  origin TEXT,
  category TEXT,
  found_in_epic_key TEXT,
  found_in_task_key TEXT,
  reproduced TEXT,
  severity_confirmed INTEGER,
  queued INTEGER,
  waiting_on TEXT,
  bug_group TEXT,
  UNIQUE (company_id, key),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key)
);
CREATE INDEX tasks_by_epic ON tasks (epic_key, status);
CREATE INDEX tasks_by_company ON tasks (company_id, type, status);
CREATE INDEX tasks_by_owner ON tasks (owner_session_id) WHERE owner_session_id IS NOT NULL;

CREATE VIRTUAL TABLE tasks_fts USING fts5 (
  title,
  description,
  tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER tasks_fts_insert AFTER INSERT ON tasks BEGIN
  INSERT INTO tasks_fts (rowid, title, description) VALUES (new.id, new.title, new.description);
END;
CREATE TRIGGER tasks_fts_update AFTER UPDATE OF title, description ON tasks BEGIN
  UPDATE tasks_fts SET title = new.title, description = new.description WHERE rowid = new.id;
END;

CREATE TABLE criteria (
  company_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  n INTEGER NOT NULL,
  text TEXT NOT NULL,
  how_to_verify TEXT NOT NULL,
  checked INTEGER NOT NULL,
  evidence TEXT,
  checked_by_session_id TEXT REFERENCES sessions (id),
  checked_at TEXT,
  PRIMARY KEY (company_id, task_key, n),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);

CREATE TABLE task_commits (
  company_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  repo TEXT NOT NULL,
  hash TEXT NOT NULL,
  message TEXT NOT NULL,
  PRIMARY KEY (company_id, task_key, position),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);

CREATE TABLE task_dependencies (
  company_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  depends_on TEXT NOT NULL,
  PRIMARY KEY (company_id, task_key, position),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key),
  FOREIGN KEY (company_id, depends_on) REFERENCES tasks (company_id, key)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE task_sessions (
  company_id TEXT NOT NULL,
  task_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  session_id TEXT NOT NULL REFERENCES sessions (id),
  PRIMARY KEY (company_id, task_key, position),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);

CREATE TABLE execution_sessions (
  company_id TEXT NOT NULL,
  epic_key TEXT NOT NULL,
  round INTEGER NOT NULL,
  session_id TEXT NOT NULL REFERENCES sessions (id),
  PRIMARY KEY (company_id, epic_key, round, session_id),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key)
);

CREATE TABLE pendencies (
  company_id TEXT NOT NULL,
  key TEXT NOT NULL,
  epic_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  options TEXT NOT NULL,
  recommendation TEXT,
  who_decides TEXT,
  blocks TEXT NOT NULL,
  status TEXT NOT NULL,
  answer TEXT,
  resolved_at TEXT,
  PRIMARY KEY (company_id, key),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key)
);
CREATE INDEX pendencies_by_epic ON pendencies (company_id, epic_key);

CREATE TABLE decisions (
  company_id TEXT NOT NULL,
  key TEXT NOT NULL,
  epic_key TEXT NOT NULL,
  text TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  source TEXT NOT NULL,
  pendency_key TEXT,
  PRIMARY KEY (company_id, key),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key),
  FOREIGN KEY (company_id, pendency_key) REFERENCES pendencies (company_id, key)
);
CREATE INDEX decisions_by_epic ON decisions (company_id, epic_key);

CREATE TABLE releases (
  company_id TEXT NOT NULL REFERENCES companies (id),
  key TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  deploy_window TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  PRIMARY KEY (company_id, key)
);

CREATE TABLE release_tasks (
  company_id TEXT NOT NULL,
  release_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  task_key TEXT NOT NULL,
  PRIMARY KEY (company_id, release_key, position),
  FOREIGN KEY (company_id, release_key) REFERENCES releases (company_id, key),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies (id),
  epic_key TEXT,
  release_key TEXT,
  task_key TEXT,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  delivered_to_session_at TEXT,
  phase TEXT,
  round INTEGER,
  mime TEXT NOT NULL,
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key),
  FOREIGN KEY (company_id, release_key) REFERENCES releases (company_id, key),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);
CREATE INDEX documents_by_epic ON documents (company_id, epic_key);

CREATE TABLE document_versions (
  document_id TEXT NOT NULL REFERENCES documents (id),
  n INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (document_id, n)
);

CREATE TABLE pull_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies (id),
  epic_key TEXT,
  release_key TEXT,
  repo TEXT NOT NULL,
  branch TEXT NOT NULL,
  base_branch TEXT NOT NULL,
  url TEXT NOT NULL,
  number INTEGER,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  state TEXT NOT NULL,
  checks TEXT NOT NULL,
  review_state TEXT NOT NULL,
  has_conflict INTEGER NOT NULL,
  synced_at TEXT,
  sort_order INTEGER,
  requires TEXT,
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key),
  FOREIGN KEY (company_id, release_key) REFERENCES releases (company_id, key)
);
CREATE INDEX pull_requests_by_epic ON pull_requests (company_id, epic_key);

CREATE TABLE pull_request_tasks (
  pull_request_id TEXT NOT NULL REFERENCES pull_requests (id),
  company_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  task_key TEXT NOT NULL,
  PRIMARY KEY (pull_request_id, position),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);

CREATE TABLE deploy_steps (
  company_id TEXT NOT NULL REFERENCES companies (id),
  epic_key TEXT,
  release_key TEXT,
  task_key TEXT,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL,
  title TEXT NOT NULL,
  done_at TEXT,
  checked_at TEXT,
  checked_by_session_id TEXT REFERENCES sessions (id),
  evidence TEXT,
  CHECK ((epic_key IS NULL) <> (release_key IS NULL)),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key),
  FOREIGN KEY (company_id, release_key) REFERENCES releases (company_id, key),
  FOREIGN KEY (company_id, task_key) REFERENCES tasks (company_id, key)
);
CREATE UNIQUE INDEX deploy_steps_of_epic ON deploy_steps (company_id, epic_key, kind, n)
  WHERE epic_key IS NOT NULL;
CREATE UNIQUE INDEX deploy_steps_of_release ON deploy_steps (company_id, release_key, kind, n)
  WHERE release_key IS NOT NULL;

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies (id),
  epic_key TEXT,
  task_key TEXT,
  type TEXT NOT NULL,
  summary TEXT NOT NULL,
  before TEXT,
  after TEXT
);
CREATE INDEX events_by_epic ON events (company_id, epic_key, at);
CREATE INDEX events_by_task ON events (company_id, task_key, id);
CREATE TRIGGER events_never_change BEFORE UPDATE ON events BEGIN
  SELECT RAISE (ABORT, 'evento não muda');
END;
CREATE TRIGGER events_never_leave BEFORE DELETE ON events BEGIN
  SELECT RAISE (ABORT, 'evento não é apagado');
END;

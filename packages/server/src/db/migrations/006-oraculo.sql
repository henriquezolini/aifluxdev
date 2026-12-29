CREATE TABLE oracle_conversations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies (id),
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  verdict TEXT,
  failure TEXT,
  session_id TEXT,
  previous_cost_usd REAL NOT NULL DEFAULT 0,
  session_cost_usd REAL NOT NULL DEFAULT 0,
  pid INTEGER,
  started_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX oracle_conversations_by_company ON oracle_conversations (company_id, updated_at);

CREATE TABLE oracle_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES oracle_conversations (id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  text TEXT NOT NULL,
  attachments TEXT NOT NULL,
  duration_ms INTEGER,
  files_read INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX oracle_messages_by_conversation ON oracle_messages (conversation_id, id);

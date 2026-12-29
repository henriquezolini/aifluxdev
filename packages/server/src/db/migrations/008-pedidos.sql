CREATE TABLE requests (
  company_id TEXT NOT NULL,
  key TEXT NOT NULL,
  epic_key TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  session_id TEXT,
  answer TEXT,
  answered_at TEXT,
  proposals TEXT NOT NULL,
  closed_at TEXT,
  PRIMARY KEY (company_id, key),
  FOREIGN KEY (company_id, epic_key) REFERENCES epics (company_id, key)
);

CREATE INDEX requests_by_epic ON requests (company_id, epic_key);

ALTER TABLE documents ADD COLUMN extension TEXT NOT NULL DEFAULT 'md';

INSERT INTO documents (id, company_id, type, title, description, mime, extension)
SELECT lower(hex(randomblob(16))), id, 'visao-geral', 'Visão geral', '', 'text/markdown', 'md'
FROM companies WHERE trim(overview) <> ''
UNION ALL
SELECT lower(hex(randomblob(16))), id, 'regras', 'Regras', '', 'text/markdown', 'md'
FROM companies WHERE trim(rules) <> '';

INSERT INTO document_versions (document_id, n, created_at, actor, bytes)
SELECT documents.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  '{"kind":"sistema","name":"migracao"}',
  save_company_text(
    companies.id,
    documents.id,
    CASE documents.type WHEN 'regras' THEN companies.rules ELSE companies.overview END
  )
FROM documents JOIN companies ON companies.id = documents.company_id
WHERE documents.epic_key IS NULL AND documents.release_key IS NULL;

ALTER TABLE companies DROP COLUMN overview;
ALTER TABLE companies DROP COLUMN rules;

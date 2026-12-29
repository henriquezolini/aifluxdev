ALTER TABLE epics ADD COLUMN external_ref TEXT;
ALTER TABLE tasks ADD COLUMN external_ref TEXT;
ALTER TABLE pendencies ADD COLUMN external_ref TEXT;
ALTER TABLE decisions ADD COLUMN external_ref TEXT;
ALTER TABLE pull_requests ADD COLUMN external_ref TEXT;
ALTER TABLE documents ADD COLUMN external_ref TEXT;
ALTER TABLE events ADD COLUMN external_ref TEXT;

CREATE UNIQUE INDEX epics_by_external_ref ON epics (company_id, external_ref);
CREATE UNIQUE INDEX tasks_by_external_ref ON tasks (company_id, external_ref);
CREATE UNIQUE INDEX pendencies_by_external_ref ON pendencies (company_id, external_ref);
CREATE UNIQUE INDEX decisions_by_external_ref ON decisions (company_id, external_ref);
CREATE UNIQUE INDEX pull_requests_by_external_ref ON pull_requests (company_id, external_ref);
CREATE UNIQUE INDEX documents_by_external_ref ON documents (company_id, external_ref);
CREATE UNIQUE INDEX events_by_external_ref ON events (company_id, external_ref);

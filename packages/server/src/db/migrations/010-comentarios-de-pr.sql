ALTER TABLE pull_requests ADD COLUMN comments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE companies ADD COLUMN github_account TEXT;

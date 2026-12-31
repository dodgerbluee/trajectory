-- Which session started connecting SSO, or confirming who someone is with it. Ending the session ends that too.
ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS session_id INTEGER REFERENCES user_sessions(id) ON DELETE CASCADE;
ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS confirms BOOLEAN NOT NULL DEFAULT FALSE;

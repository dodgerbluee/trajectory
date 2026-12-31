-- An SSO account belongs to the server that vouched for it, not to the name an admin gave that server.
-- The app fills in the issuer of existing accounts when it starts, because it may come from OAUTH_ISSUER_URL.
ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_issuer TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth_identity_unique
  ON users (oauth_provider, COALESCE(oauth_issuer, ''), oauth_provider_id)
  WHERE oauth_provider IS NOT NULL AND oauth_provider_id IS NOT NULL;
DROP INDEX IF EXISTS idx_users_oauth_provider_id_unique;

-- Set when someone who is already signed in connects SSO to their account.
ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS link_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;

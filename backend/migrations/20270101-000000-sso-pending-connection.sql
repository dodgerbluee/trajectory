-- Someone signed in with SSO whose username or email an account here already has, until they enter its
-- password. The browser holds the token, and only its hash is stored. Nothing about it is in an address.
CREATE TABLE IF NOT EXISTS oauth_pending_connections (
  token_hash VARCHAR(255) PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_name VARCHAR(100) NOT NULL,
  issuer TEXT NOT NULL,
  subject VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_pending_connections_user ON oauth_pending_connections(user_id);

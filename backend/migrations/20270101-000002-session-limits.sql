-- A session now ends 7 days after signing in, and after 12 hours without use. Ones from before end no later.
UPDATE user_sessions SET expires_at = LEAST(expires_at, created_at + INTERVAL '168 hours', last_used_at + INTERVAL '12 hours');

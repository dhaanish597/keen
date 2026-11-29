-- AI signal layer: counters for rate limits and the per-session model-call cap (R6.4).
-- `key` is a session ID or an HMAC client key, never a raw IP. `expires_at` is the window end
-- (or creation plus 2 days for whole-session rows); a daily cron deletes expired rows (R6.7).
CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
) WITHOUT ROWID;
CREATE INDEX rate_limits_expires ON rate_limits (expires_at);

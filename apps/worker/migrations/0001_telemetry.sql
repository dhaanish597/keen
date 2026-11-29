-- AI signal layer: one row per model attempt, plus one per lexicon-only response (R7.1, R7.2).
-- No content columns: no window text, evidence, model output, IP or token ever reaches this table.
CREATE TABLE telemetry (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,
  route TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('groq', 'workers_ai', 'lexicon')),
  model TEXT NOT NULL,
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  degraded INTEGER NOT NULL CHECK (degraded IN (0, 1)),
  retry INTEGER NOT NULL CHECK (retry IN (0, 1)),
  outcome TEXT NOT NULL CHECK (outcome IN ('ok', 'timeout', 'rate_limited', 'schema_error', 'http_error'))
);
CREATE INDEX telemetry_ts ON telemetry (ts);

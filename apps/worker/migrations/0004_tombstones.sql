-- Graveyard (replay-graveyard 8.1): tombstones are keys and numbers, never words. No text field, no
-- session or station ID, no IP and no time finer than a day. A row stays `pending` until the owner
-- approves it; the public list reads approved rows only.
CREATE TABLE tombstones (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved')),
  family TEXT NOT NULL CHECK (family IN ('digital_arrest', 'courier_customs', 'bank_kyc',
    'investment_group', 'electricity', 'relative_emergency', 'tech_support', 'job_task', 'unknown')),
  max_stage INTEGER NOT NULL CHECK (max_stage BETWEEN 3 AND 5),
  trail TEXT NOT NULL CHECK (length(trail) BETWEEN 1 AND 9),
  explanation TEXT NOT NULL CHECK (length(explanation) <= 160),
  lang TEXT NOT NULL CHECK (lang IN ('en', 'hi', 'ta')),
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  source TEXT NOT NULL CHECK (source IN ('live', 'replay')),
  approved_day TEXT CHECK (approved_day IS NULL OR approved_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  CHECK ((status = 'approved') = (approved_day IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX tombstones_public ON tombstones (status, approved_day DESC, id DESC);
CREATE INDEX tombstones_pending_day ON tombstones (status, day);

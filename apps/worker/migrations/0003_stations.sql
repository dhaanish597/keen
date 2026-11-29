-- Guardian switchboard (D14): stations, their paired guardians and short-lived pairing codes.
-- D1 holds no transcript, caller number, caller name, session ID or call time (R18.1).
CREATE TABLE stations (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'hi', 'ta')),
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE guardians (
  id TEXT PRIMARY KEY,
  station_id TEXT NOT NULL REFERENCES stations (id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram', 'seance')),
  chat_id INTEGER,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'hi', 'ta')),
  created_at INTEGER NOT NULL,
  CHECK ((channel = 'telegram') = (chat_id IS NOT NULL)),
  UNIQUE (station_id, chat_id)
) WITHOUT ROWID;
CREATE INDEX guardians_station ON guardians (station_id);
CREATE INDEX guardians_chat ON guardians (chat_id);

CREATE TABLE pairing_codes (
  nonce TEXT PRIMARY KEY,
  station_id TEXT NOT NULL REFERENCES stations (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
) WITHOUT ROWID;
CREATE INDEX pairing_codes_expires ON pairing_codes (expires_at);

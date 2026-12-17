-- Local server schema. Apply explicitly to a dedicated database.
CREATE TABLE IF NOT EXISTS jb_guest_links (
  guest_id text PRIMARY KEY,
  account_id text NOT NULL,
  manifest text NOT NULL,
  linked_at_ms bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS jb_sessions (
  id text PRIMARY KEY,
  revision integer NOT NULL CHECK (revision >= 0),
  state jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS jb_account_history (
  account_id text NOT NULL,
  session_id text NOT NULL REFERENCES jb_sessions(id),
  player_id text NOT NULL,
  PRIMARY KEY (account_id, session_id)
);
CREATE TABLE IF NOT EXISTS jb_receipts (
  session_id text NOT NULL REFERENCES jb_sessions(id),
  actor_id text NOT NULL,
  command_id text NOT NULL,
  payload_hash text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (session_id, actor_id, command_id)
);
CREATE TABLE IF NOT EXISTS jb_events (
  session_id text NOT NULL REFERENCES jb_sessions(id),
  revision integer NOT NULL,
  event jsonb NOT NULL,
  PRIMARY KEY (session_id, revision)
);
CREATE TABLE IF NOT EXISTS jb_deadlines (
  session_id text NOT NULL REFERENCES jb_sessions(id),
  phase_revision integer NOT NULL CHECK (phase_revision >= 0),
  due_at_ms bigint NOT NULL,
  lease_until_ms bigint,
  lease_token text,
  PRIMARY KEY (session_id, phase_revision)
);
CREATE INDEX IF NOT EXISTS jb_deadlines_due ON jb_deadlines (due_at_ms);

CREATE TABLE IF NOT EXISTS jb_rooms (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  revision integer NOT NULL CHECK (revision >= 0),
  state jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS jb_room_receipts (
  actor_id text NOT NULL,
  command_id text NOT NULL,
  room_id text NOT NULL REFERENCES jb_rooms(id),
  payload_hash text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (actor_id, command_id)
);
CREATE TABLE IF NOT EXISTS jb_presence (
  room_id text NOT NULL REFERENCES jb_rooms(id),
  subject text NOT NULL,
  last_seen_ms bigint NOT NULL,
  next_check_ms bigint,
  PRIMARY KEY (room_id, subject)
);
CREATE INDEX IF NOT EXISTS jb_presence_due ON jb_presence(next_check_ms) WHERE next_check_ms IS NOT NULL;
ALTER TABLE jb_presence ADD COLUMN IF NOT EXISTS last_input_ms bigint;
UPDATE jb_presence SET last_input_ms=last_seen_ms WHERE last_input_ms IS NULL;
CREATE INDEX IF NOT EXISTS jb_presence_input ON jb_presence(last_input_ms);

CREATE TABLE IF NOT EXISTS jb_drawings (
  session_id text NOT NULL REFERENCES jb_sessions(id),
  drawing_id text NOT NULL,
  owner_id text NOT NULL,
  phase_revision integer NOT NULL CHECK (phase_revision >= 0),
  revision integer NOT NULL CHECK (revision >= 0),
  journal bytea NOT NULL,
  layer_owners jsonb NOT NULL DEFAULT '{}'::jsonb,
  operation_actors jsonb NOT NULL DEFAULT '{}'::jsonb,
  operation_history jsonb NOT NULL DEFAULT '{}'::jsonb,
  frozen_ref jsonb,
  png bytea,
  PRIMARY KEY (session_id, drawing_id),
  CHECK ((frozen_ref IS NULL) = (png IS NULL))
);
ALTER TABLE jb_drawings ADD COLUMN IF NOT EXISTS layer_owners jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE jb_drawings ADD COLUMN IF NOT EXISTS operation_actors jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE jb_drawings ADD COLUMN IF NOT EXISTS operation_history jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Kognitos automation runs and execution logs mirrored in Supabase for dashboards.
-- Safe to run more than once (IF NOT EXISTS / DROP POLICY IF EXISTS).

CREATE TABLE IF NOT EXISTS automation_runs (
  id text PRIMARY KEY,
  automation_id text NOT NULL,
  resource_name text NOT NULL,
  status text NOT NULL DEFAULT 'unknown',
  create_time timestamptz,
  update_time timestamptz,
  finished_at timestamptz,
  detail jsonb NOT NULL DEFAULT '{}',
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_automation_id ON automation_runs(automation_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_update_time ON automation_runs(update_time DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS automation_run_events (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES automation_runs(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL,
  event_type text,
  description text,
  payload jsonb NOT NULL DEFAULT '{}',
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_run_events_run_id ON automation_run_events(run_id);
CREATE INDEX IF NOT EXISTS idx_automation_run_events_occurred ON automation_run_events(occurred_at DESC);

ALTER TABLE automation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_run_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read" ON automation_runs;
CREATE POLICY "Allow public read" ON automation_runs FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public read" ON automation_run_events;
CREATE POLICY "Allow public read" ON automation_run_events FOR SELECT USING (true);

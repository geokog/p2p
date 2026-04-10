-- Run this file once in Supabase Dashboard → SQL Editor (new project).
-- Then: npm run db:seed

-- Workflow Template: Approval Requests Schema

-- ── Enums ──────────────────────────────────────────────────────
CREATE TYPE request_status AS ENUM ('draft','submitted','under_review','approved','rejected','closed');
CREATE TYPE user_role AS ENUM ('requester','reviewer','manager','admin');
CREATE TYPE priority AS ENUM ('urgent','standard');

-- ── Tables (dependency order) ──────────────────────────────────

CREATE TABLE organizations (id text PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, created_at timestamptz DEFAULT now());

CREATE TABLE users (id text PRIMARY KEY, org_id text NOT NULL REFERENCES organizations(id), full_name text NOT NULL, email text NOT NULL, role user_role NOT NULL, avatar_url text, created_at timestamptz DEFAULT now());

CREATE TABLE requests (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id),
  title text NOT NULL,
  description text,
  requester_id text NOT NULL REFERENCES users(id),
  assigned_to text REFERENCES users(id),
  status request_status NOT NULL DEFAULT 'draft',
  priority priority NOT NULL DEFAULT 'standard',
  category text NOT NULL,
  estimated_value numeric(12,2) DEFAULT 0,
  submitted_at timestamptz,
  decided_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  kognitos_run_id text,
  episode_id text
);

CREATE TABLE documents (id text PRIMARY KEY, request_id text NOT NULL REFERENCES requests(id), file_name text NOT NULL, document_type text NOT NULL, size_bytes integer DEFAULT 0, source text DEFAULT 'manual_upload', created_at timestamptz DEFAULT now());

CREATE TABLE comments (id text PRIMARY KEY, request_id text NOT NULL REFERENCES requests(id), author_id text NOT NULL REFERENCES users(id), content text NOT NULL, created_at timestamptz DEFAULT now());

CREATE TABLE audit_events (id text PRIMARY KEY, request_id text NOT NULL REFERENCES requests(id), action text NOT NULL, actor_id text, details jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());

CREATE TABLE notifications (id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), request_id text REFERENCES requests(id), message text NOT NULL, is_read boolean DEFAULT false, created_at timestamptz DEFAULT now());

CREATE TABLE rules (id text PRIMARY KEY, name text NOT NULL, description text, category text, is_active boolean DEFAULT true, criteria text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());

-- ── Indexes ────────────────────────────────────────────────────
CREATE INDEX idx_requests_status ON requests(status);
CREATE INDEX idx_requests_assigned ON requests(assigned_to);
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_audit_events_request ON audit_events(request_id);

-- ── Row Level Security ─────────────────────────────────────────
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read" ON organizations FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON users FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON requests FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON documents FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON comments FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON audit_events FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON notifications FOR SELECT USING (true);
CREATE POLICY "Allow public read" ON rules FOR SELECT USING (true);

-- ── 00000000000001_chat.sql ─────────────────────────────────
-- Chat sessions and messages for the AI assistant

CREATE TABLE chat_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE chat_messages (
  id text PRIMARY KEY,
  session_id text NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content text NOT NULL DEFAULT '',
  tool_call jsonb,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- Read policies
CREATE POLICY "Users can read own sessions"
  ON chat_sessions FOR SELECT USING (true);

CREATE POLICY "Users can read messages in accessible sessions"
  ON chat_messages FOR SELECT USING (true);

-- Write policies
CREATE POLICY "Users can insert own sessions"
  ON chat_sessions FOR INSERT WITH CHECK (true);

CREATE POLICY "Users can update own sessions"
  ON chat_sessions FOR UPDATE USING (true);

CREATE POLICY "Users can delete own sessions"
  ON chat_sessions FOR DELETE USING (true);

CREATE POLICY "Users can insert messages"
  ON chat_messages FOR INSERT WITH CHECK (true);

CREATE POLICY "Users can delete messages in own sessions"
  ON chat_messages FOR DELETE USING (true);

CREATE INDEX idx_chat_sessions_user_id ON chat_sessions(user_id);
CREATE INDEX idx_chat_messages_session_id ON chat_messages(session_id);
CREATE INDEX idx_chat_messages_created_at ON chat_messages(created_at);

-- ── 00000000000002_exec_sql.sql ─────────────────────────────
-- Server-side SQL execution function (used by the AI chatbot)
-- Only accessible with the service_role key, never from the browser

CREATE OR REPLACE FUNCTION exec_sql(query text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  result jsonb;
BEGIN
  EXECUTE 'SELECT jsonb_agg(row_to_json(t)) FROM (' || query || ') t' INTO result;
  RETURN COALESCE(result, '[]'::jsonb);
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION '%', SQLERRM;
END;
$$;

-- Restrict to service_role only
REVOKE ALL ON FUNCTION exec_sql(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION exec_sql(text) FROM anon;
REVOKE ALL ON FUNCTION exec_sql(text) FROM authenticated;

-- ── 00000000000003_exec_write_sql.sql ───────────────────────
-- Write-capable SQL execution for the AI chatbot
-- Returns affected row count and any RETURNING data

CREATE OR REPLACE FUNCTION exec_write_sql(query text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  result jsonb;
  affected int;
BEGIN
  EXECUTE query;
  GET DIAGNOSTICS affected = ROW_COUNT;
  result := jsonb_build_object('affected_rows', affected);
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION '%', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION exec_write_sql(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION exec_write_sql(text) FROM anon;
REVOKE ALL ON FUNCTION exec_write_sql(text) FROM authenticated;

-- ── 00000000000004_automation_runs.sql ───────────────────────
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

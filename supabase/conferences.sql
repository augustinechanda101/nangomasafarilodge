-- Run this once in the Supabase SQL editor.
-- Conferences get a real date so they can surface on the monthly calendar,
-- in day alerts, and under the rooms grids.

CREATE TABLE IF NOT EXISTS conferences (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  venue       TEXT NOT NULL,
  event_date  DATE NOT NULL,
  end_date    DATE,
  client_name TEXT,
  amount      NUMERIC(10,2),
  invoice     TEXT,
  notes       TEXT,
  created_by  UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conferences_date_idx ON conferences (event_date);

ALTER TABLE conferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mvp read conferences"   ON conferences FOR SELECT USING (true);
CREATE POLICY "mvp insert conferences" ON conferences FOR INSERT WITH CHECK (true);
CREATE POLICY "mvp delete conferences" ON conferences FOR DELETE USING (true);

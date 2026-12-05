-- Run this once in the Supabase SQL editor.
-- Conference bills: extra charges (food, drinks, custom items) attached to a
-- recorded conference. They accumulate unpaid on the conference folio and are
-- settled together as one event payment from the Events & Conference desk.

CREATE TABLE IF NOT EXISTS conference_bills (
  id               BIGSERIAL PRIMARY KEY,
  conference_id    BIGINT NOT NULL REFERENCES conferences(id) ON DELETE CASCADE,
  description      TEXT NOT NULL,
  items            JSONB,
  amount           NUMERIC(10,2) NOT NULL,
  settled          BOOLEAN NOT NULL DEFAULT false,
  payment_invoice  TEXT,
  created_by       UUID REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided           BOOLEAN NOT NULL DEFAULT false,
  void_reason      TEXT,
  voided_by        UUID REFERENCES users(id),
  voided_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS conference_bills_conf_idx ON conference_bills (conference_id);

ALTER TABLE conference_bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "mvp read conference bills"   ON conference_bills FOR SELECT USING (true);
CREATE POLICY "mvp insert conference bills" ON conference_bills FOR INSERT WITH CHECK (true);
CREATE POLICY "mvp update conference bills" ON conference_bills FOR UPDATE USING (true);
CREATE POLICY "mvp delete conference bills" ON conference_bills FOR DELETE USING (true);

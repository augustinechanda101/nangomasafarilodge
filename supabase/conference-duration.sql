-- Run this once in the Supabase SQL editor.
-- Conferences can span multiple days: end_date is the last day the event runs.
-- NULL means a single-day event (ends on event_date). Alerts, calendar grids,
-- and the events desk treat the conference as active through end_date, and the
-- desk stops accepting new bills once the conference has ended.

ALTER TABLE conferences ADD COLUMN IF NOT EXISTS end_date DATE;

CREATE INDEX IF NOT EXISTS conferences_end_idx ON conferences (end_date);

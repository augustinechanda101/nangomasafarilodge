-- Run this once in the Supabase SQL editor to seed a sample conference.
-- Dates are relative to today so the seed stays useful whenever it runs:
-- a 3-day conference starting 5 days from now (covers alerts, grids, and the
-- upcoming list), plus one single-day event tomorrow.

INSERT INTO conferences (name, venue, event_date, end_date, client_name, amount, notes)
VALUES
  ('Harvest Festival Planning', 'Conference Room', CURRENT_DATE + 5, CURRENT_DATE + 7, 'Nangoma Farms', 150000,
   'Seeded sample — multi-day event'),
  ('Team Building Workshop', 'Bar & Restaurant', CURRENT_DATE + 1, NULL, 'HR Dept', 80000,
   'Seeded sample — single day');

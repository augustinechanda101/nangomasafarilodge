-- Wipe all transactional data — bookings, stays, payments, charges, holds,
-- conferences + their bills, restaurant orders, logs, notifications.
-- Keeps master/setup data: locations, rooms, users (staff), services,
-- menu_items — so logins, rooms and menus survive.
--
-- RESTART IDENTITY resets serial counters; CASCADE covers the FKs pointing
-- at bookings/conferences (nothing cascades into the kept tables — they are
-- referenced, not referencing).
--
-- Run in the Supabase SQL editor. THERE IS NO UNDO.

BEGIN;

TRUNCATE TABLE
  conference_bills,
  restaurant_orders,
  stays,
  holds,
  charges,
  payments,
  notifications,
  activity_log,
  bookings,
  conferences
RESTART IDENTITY CASCADE;

COMMIT;

-- ---------------------------------------------------------------
-- OPTIONAL: also wipe setup data. Uncomment only if you really mean it.
-- ---------------------------------------------------------------
-- TRUNCATE TABLE menu_items, services RESTART IDENTITY CASCADE;
--
-- WARNING: truncating rooms/locations removes the room list the whole
-- app is built on — only do this if you're re-seeding immediately.
-- TRUNCATE TABLE rooms RESTART IDENTITY CASCADE;
-- TRUNCATE TABLE locations RESTART IDENTITY CASCADE;
--
-- WARNING: staff logins live in BOTH public.users and auth.users.
-- Truncating public.users alone leaves orphaned auth accounts — use
-- the Supabase dashboard (Authentication > Users) to remove people
-- instead. Do NOT truncate public.users here.

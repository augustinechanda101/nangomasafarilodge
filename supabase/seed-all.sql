-- Full demo seed — covers every app scenario across past / today / tomorrow /
-- next week / future dates. Pair with wipe-data.sql for a clean slate:
-- this script is NOT idempotent (re-running duplicates bookings/conferences).
--
-- Run in the Supabase SQL editor AFTER wipe-data.sql. Rooms and staff are
-- resolved dynamically from the live DB — missing rooms just skip those
-- scenarios; no approved staff user skips restaurant_orders only.

DO $$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Africa/Lusaka')::date;
  v_staff  uuid;
  v_r1 int; v_r2 int; v_r3 int; v_r4 int; v_r5 int; v_r6 int; v_r7 int; v_r8 int;
  v_b1 int; v_b2 int; v_b3 int; v_b4 int; v_b5 int; v_b6 int; v_b7 int;
  v_b8 int; v_b9 int; v_b10 int; v_b11 int; v_b12 int; v_b13 int;
  v_c1 bigint; v_c2 bigint; v_c3 bigint; v_c4 bigint; v_c5 bigint;
  v_pay int; v_chg int;
  -- Build a timestamptz on a Lusaka date+time regardless of session TZ
  -- usage:  ts(v_today - 14, '16:00')
BEGIN
  -- ---- Resolve room ids (first 8 rooms by id) and a staff user ------------
  SELECT id INTO v_r1 FROM rooms ORDER BY id LIMIT 1 OFFSET 0;
  SELECT id INTO v_r2 FROM rooms ORDER BY id LIMIT 1 OFFSET 1;
  SELECT id INTO v_r3 FROM rooms ORDER BY id LIMIT 1 OFFSET 2;
  SELECT id INTO v_r4 FROM rooms ORDER BY id LIMIT 1 OFFSET 3;
  SELECT id INTO v_r5 FROM rooms ORDER BY id LIMIT 1 OFFSET 4;
  SELECT id INTO v_r6 FROM rooms ORDER BY id LIMIT 1 OFFSET 5;
  SELECT id INTO v_r7 FROM rooms ORDER BY id LIMIT 1 OFFSET 6;
  SELECT id INTO v_r8 FROM rooms ORDER BY id LIMIT 1 OFFSET 7;
  SELECT id INTO v_staff FROM users WHERE status = 'approved' ORDER BY created_at LIMIT 1;

  IF v_r1 IS NULL THEN
    RAISE NOTICE 'No rooms found — seed rooms/locations first. Aborting.';
    RETURN;
  END IF;

  -- =======================================================================
  -- BOOKINGS + STAYS + ROOM PAYMENTS
  -- Stay ranges are staggered per room — the active-stay exclusion
  -- constraint rejects any overlap on the same room.
  --   r1: B1 (-14→-11) · B7 (0→+3) · B10 (+7→+10)
  --   r2: B2 (-7→-5) · B11 (+3→+5 inactive)
  --   r3: B3 (-2→0)  · B12 (+4→+6)
  --   r4: B4 (-2→0)  · B12 (+4→+6)
  --   r5: B5 (-1→+2) · B13 (+30→+32)
  --   r6: B6 (0→+2)
  --   r7: B8 (-1→+2 no-show)
  --   r8: B9 (+1→+3)
  -- =======================================================================

  -- B1 · checked out 14 days ago, 3 nights — clean history
  INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
    status, checked_in_at, checked_in_by, checked_out_at, checked_out_by, created_by, created_at)
  VALUES ('INV-SEED-01', 'Chanda Bwalya', '+260 977 412 883',
    ((v_today - 14)::text || ' 16:00+02')::timestamptz, ((v_today - 11)::text || ' 10:00+02')::timestamptz,
    'checked_out', ((v_today - 14)::text || ' 16:05+02')::timestamptz, v_staff,
    ((v_today - 11)::text || ' 09:50+02')::timestamptz, v_staff, v_staff,
    ((v_today - 16)::text || ' 11:20+02')::timestamptz)
  RETURNING id INTO v_b1;
  INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
    VALUES (v_b1, v_r1, ((v_today - 14)::text || ' 16:00+02')::timestamptz, ((v_today - 11)::text || ' 10:00+02')::timestamptz);
  INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
    VALUES (v_b1, 4500, 'Mobile money', 'Full payment', 'INV-SEED-01', 'room', v_staff, ((v_today - 14)::text || ' 10:02+02')::timestamptz);

  -- B2 · checked out 7 days ago — folio extras settled via 'extra' payment
  IF v_r2 IS NOT NULL THEN
  INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
    status, checked_in_at, checked_in_by, checked_out_at, checked_out_by, created_by, created_at)
  VALUES ('INV-SEED-02', 'Mutinta Phiri', '+260 966 201 445',
    ((v_today - 7)::text || ' 15:30+02')::timestamptz, ((v_today - 5)::text || ' 10:00+02')::timestamptz,
    'checked_out', ((v_today - 7)::text || ' 15:45+02')::timestamptz, v_staff,
    ((v_today - 5)::text || ' 09:40+02')::timestamptz, v_staff, v_staff,
    ((v_today - 8)::text || ' 14:00+02')::timestamptz)
  RETURNING id INTO v_b2;
  INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
    VALUES (v_b2, v_r2, ((v_today - 7)::text || ' 15:30+02')::timestamptz, ((v_today - 5)::text || ' 10:00+02')::timestamptz);
  INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
    VALUES (v_b2, 3000, 'Bank transfer', 'Full payment', 'INV-SEED-02', 'room', v_staff, ((v_today - 7)::text || ' 09:15+02')::timestamptz);
  -- the settled extras (charges below) were paid the day before checkout
  INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
    VALUES (v_b2, 740, 'Cash', 'Extras settlement', 'INV-SEED-02', 'extra', v_staff, ((v_today - 6)::text || ' 20:10+02')::timestamptz);
  END IF;

  -- B3 · checked out this morning — "departure done" for today
  IF v_r3 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, checked_in_at, checked_in_by, checked_out_at, checked_out_by, created_by, created_at)
    VALUES ('INV-SEED-03', 'Peter Tembo', '+260 955 118 047',
      ((v_today - 2)::text || ' 16:00+02')::timestamptz, (v_today::text || ' 10:00+02')::timestamptz,
      'checked_out', ((v_today - 2)::text || ' 16:10+02')::timestamptz, v_staff,
      (v_today::text || ' 09:30+02')::timestamptz, v_staff, v_staff,
      ((v_today - 3)::text || ' 10:00+02')::timestamptz)
    RETURNING id INTO v_b3;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b3, v_r3, ((v_today - 2)::text || ' 16:00+02')::timestamptz, (v_today::text || ' 10:00+02')::timestamptz);
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b3, 2600, 'Mobile money', 'Full payment', 'INV-SEED-03', 'room', v_staff, ((v_today - 2)::text || ' 11:00+02')::timestamptz);
  END IF;

  -- B4 · in-house, due out TODAY — pending departure alert
  IF v_r4 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, checked_in_at, checked_in_by, created_by, created_at)
    VALUES ('INV-SEED-04', 'Natasha Zulu', '+260 977 330 512',
      ((v_today - 2)::text || ' 14:00+02')::timestamptz, (v_today::text || ' 10:00+02')::timestamptz,
      'checked_in', ((v_today - 2)::text || ' 14:20+02')::timestamptz, v_staff, v_staff,
      ((v_today - 4)::text || ' 09:00+02')::timestamptz)
    RETURNING id INTO v_b4;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b4, v_r4, ((v_today - 2)::text || ' 14:00+02')::timestamptz, (v_today::text || ' 10:00+02')::timestamptz);
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b4, 3000, 'Cash', 'Full payment', 'INV-SEED-04', 'room', v_staff, ((v_today - 2)::text || ' 14:25+02')::timestamptz);
  END IF;

  -- B5 · in-house, leaves +2d — partial payment + unpaid folio = balance alert
  IF v_r5 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, checked_in_at, checked_in_by, created_by, created_at)
    VALUES ('INV-SEED-05', 'Mwansa Kunda', '+260 966 847 190',
      ((v_today - 1)::text || ' 17:00+02')::timestamptz, ((v_today + 2)::text || ' 10:00+02')::timestamptz,
      'checked_in', ((v_today - 1)::text || ' 17:15+02')::timestamptz, v_staff, v_staff,
      ((v_today - 2)::text || ' 13:00+02')::timestamptz)
    RETURNING id INTO v_b5;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b5, v_r5, ((v_today - 1)::text || ' 17:00+02')::timestamptz, ((v_today + 2)::text || ' 10:00+02')::timestamptz);
    -- only part of the room paid — the rest plus folio charges shows as owing
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b5, 2000, 'Mobile money', 'Part payment', 'INV-SEED-05', 'room', v_staff, ((v_today - 1)::text || ' 17:20+02')::timestamptz);
    -- unpaid folio charges → balance alert
    INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
      VALUES (v_b5, 'restaurant', '2× Full English, 1× MYO Style Salad', 540,
        '[{"name":"Full English","qty":2,"price":220,"kind":"restaurant"},{"name":"MYO Style Salad","qty":1,"price":100,"kind":"restaurant"}]'::jsonb,
        v_staff, ((v_today - 1)::text || ' 08:45+02')::timestamptz);
    INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
      VALUES (v_b5, 'bar', '2× Castle Lite, 1× Mosi Lager', 100,
        '[{"name":"Castle Lite","qty":2,"price":35,"kind":"bar"},{"name":"Mosi Lager","qty":1,"price":30,"kind":"bar"}]'::jsonb,
        v_staff, ((v_today - 1)::text || ' 21:30+02')::timestamptz);
    INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
      VALUES (v_b5, 'activity', '2× Quad Bike Rides — Adult', 300,
        '[{"name":"Quad Bike Rides — Adult","qty":2,"price":150,"kind":"activity"}]'::jsonb,
        v_staff, (v_today::text || ' 09:15+02')::timestamptz);
    -- a voided charge for the records/voided views
    INSERT INTO charges (booking_id, category, description, amount, added_by, created_at, voided, void_reason, voided_by)
      VALUES (v_b5, 'bar', 'Minibar restock', 500, v_staff,
        ((v_today - 1)::text || ' 22:00+02')::timestamptz, true, 'Charged to wrong room', v_staff);
  END IF;

  -- B6 · checked in today — "arrival done"
  IF v_r6 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, checked_in_at, checked_in_by, created_by, created_at)
    VALUES ('INV-SEED-06', 'Derrick Sichone', '+260 977 558 203',
      (v_today::text || ' 15:30+02')::timestamptz, ((v_today + 2)::text || ' 10:00+02')::timestamptz,
      'checked_in', (v_today::text || ' 15:40+02')::timestamptz, v_staff, v_staff,
      ((v_today - 1)::text || ' 10:30+02')::timestamptz)
    RETURNING id INTO v_b6;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b6, v_r6, (v_today::text || ' 15:30+02')::timestamptz, ((v_today + 2)::text || ' 10:00+02')::timestamptz);
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b6, 3000, 'Bank transfer', 'Full payment', 'INV-SEED-06', 'room', v_staff, (v_today::text || ' 09:00+02')::timestamptz);
  END IF;

  -- B7 · booked, arrival today — pending arrival
  INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
    status, created_by, created_at)
  VALUES ('INV-SEED-07', 'Lombe Chileshe', '+260 955 720 388',
    (v_today::text || ' 16:00+02')::timestamptz, ((v_today + 3)::text || ' 10:00+02')::timestamptz,
    'booked', v_staff, ((v_today - 2)::text || ' 16:00+02')::timestamptz)
  RETURNING id INTO v_b7;
  INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
    VALUES (v_b7, v_r1, (v_today::text || ' 16:00+02')::timestamptz, ((v_today + 3)::text || ' 10:00+02')::timestamptz);
  INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
    VALUES (v_b7, 4500, 'Mobile money', 'Full payment', 'INV-SEED-07', 'room', v_staff, ((v_today - 2)::text || ' 16:05+02')::timestamptz);

  -- B8 · booked yesterday, never arrived — no-show alert
  IF v_r7 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, created_by, created_at)
    VALUES ('INV-SEED-08', 'Grace Mumba', '+260 966 113 774',
      ((v_today - 1)::text || ' 16:00+02')::timestamptz, ((v_today + 1)::text || ' 10:00+02')::timestamptz,
      'booked', v_staff, ((v_today - 3)::text || ' 12:00+02')::timestamptz)
    RETURNING id INTO v_b8;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b8, v_r7, ((v_today - 1)::text || ' 16:00+02')::timestamptz, ((v_today + 1)::text || ' 10:00+02')::timestamptz);
  END IF;

  -- B9 · arrival tomorrow
  IF v_r8 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, created_by, created_at)
    VALUES ('INV-SEED-09', 'Kennedy Zimba', '+260 977 640 551',
      ((v_today + 1)::text || ' 15:00+02')::timestamptz, ((v_today + 3)::text || ' 10:00+02')::timestamptz,
      'booked', v_staff, (v_today::text || ' 08:00+02')::timestamptz)
    RETURNING id INTO v_b9;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b9, v_r8, ((v_today + 1)::text || ' 15:00+02')::timestamptz, ((v_today + 3)::text || ' 10:00+02')::timestamptz);
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b9, 3000, 'Cash', 'Full payment', 'INV-SEED-09', 'room', v_staff, (v_today::text || ' 08:05+02')::timestamptz);
  END IF;

  -- B10 · arrival next week (+7d)
  INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
    status, created_by, created_at)
  VALUES ('INV-SEED-10', 'Women''s Fellowship Retreat', '+260 955 902 117',
    ((v_today + 7)::text || ' 14:00+02')::timestamptz, ((v_today + 10)::text || ' 10:00+02')::timestamptz,
    'booked', v_staff, ((v_today - 1)::text || ' 15:00+02')::timestamptz)
  RETURNING id INTO v_b10;
  INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
    VALUES (v_b10, v_r1, ((v_today + 7)::text || ' 14:00+02')::timestamptz, ((v_today + 10)::text || ' 10:00+02')::timestamptz);
  INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
    VALUES (v_b10, 2250, 'Bank transfer', '50% deposit', 'INV-SEED-10', 'room', v_staff, ((v_today - 1)::text || ' 15:10+02')::timestamptz);

  -- B11 · cancelled future booking — stay marked inactive so it frees the room
  IF v_r2 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, created_by, created_at)
    VALUES ('INV-SEED-11', 'Bwalya Ng''andu', '+260 966 304 882',
      ((v_today + 3)::text || ' 16:00+02')::timestamptz, ((v_today + 5)::text || ' 10:00+02')::timestamptz,
      'cancelled', v_staff, ((v_today - 5)::text || ' 11:00+02')::timestamptz)
    RETURNING id INTO v_b11;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at, active)
      VALUES (v_b11, v_r2, ((v_today + 3)::text || ' 16:00+02')::timestamptz, ((v_today + 5)::text || ' 10:00+02')::timestamptz, false);
  END IF;

  -- B12 · multi-room group booking next week
  IF v_r3 IS NOT NULL AND v_r4 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, created_by, created_at)
    VALUES ('INV-SEED-12', 'Zambia Scouts Group', '+260 977 805 640',
      ((v_today + 4)::text || ' 15:00+02')::timestamptz, ((v_today + 6)::text || ' 10:00+02')::timestamptz,
      'booked', v_staff, ((v_today - 2)::text || ' 10:00+02')::timestamptz)
    RETURNING id INTO v_b12;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at) VALUES
      (v_b12, v_r3, ((v_today + 4)::text || ' 15:00+02')::timestamptz, ((v_today + 6)::text || ' 10:00+02')::timestamptz),
      (v_b12, v_r4, ((v_today + 4)::text || ' 15:00+02')::timestamptz, ((v_today + 6)::text || ' 10:00+02')::timestamptz);
    INSERT INTO payments (booking_id, amount, method, reference, invoice, kind, recorded_by, recorded_at)
      VALUES (v_b12, 6000, 'Bank transfer', 'Group — 2 rooms', 'INV-SEED-12', 'room', v_staff, ((v_today - 2)::text || ' 10:15+02')::timestamptz);
  END IF;

  -- B13 · far-future booking (+30d)
  IF v_r5 IS NOT NULL THEN
    INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at,
      status, created_by, created_at)
    VALUES ('INV-SEED-13', 'Return Guest Moyo', '+260 955 677 020',
      ((v_today + 30)::text || ' 16:00+02')::timestamptz, ((v_today + 32)::text || ' 10:00+02')::timestamptz,
      'booked', v_staff, (v_today::text || ' 07:30+02')::timestamptz)
    RETURNING id INTO v_b13;
    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
      VALUES (v_b13, v_r5, ((v_today + 30)::text || ' 16:00+02')::timestamptz, ((v_today + 32)::text || ' 10:00+02')::timestamptz);
  END IF;

  -- =======================================================================
  -- WALK-IN PAYMENTS — every desk, spread across dates and methods
  -- =======================================================================
  INSERT INTO payments (booking_id, amount, method, invoice, guest_name, description, kind, category, recorded_by, recorded_at) VALUES
    (NULL, 300, 'Cash', 'ACT-SEED-01', 'School Trip', '4× Swimming — Child, 2× Obstacle Course — Child', 'walk-in', 'activity', v_staff, ((v_today - 3)::text || ' 11:00+02')::timestamptz),
    (NULL, 1000, 'Mobile money', 'ACT-SEED-02', 'Mutale Kids Party', '10× Obstacle Course — Child, 10× Swimming — Child', 'walk-in', 'activity', v_staff, ((v_today - 1)::text || ' 15:00+02')::timestamptz),
    (NULL, 300, 'Mobile money', 'ACT-SEED-03', 'Walk-in', '2× Quad Bike Rides — Adult', 'walk-in', 'activity', v_staff, (v_today::text || ' 10:30+02')::timestamptz),
    (NULL, 5350, 'Bank transfer', 'EVT-SEED-01', 'Cathedral Choir', 'Conference - Choir Annual Retreat at Farm House, 25× Buffet (per person)', 'walk-in', 'event', v_staff, ((v_today - 5)::text || ' 15:00+02')::timestamptz),
    (NULL, 1600, 'Cash', 'EVT-SEED-02', 'Rotary Club', 'Conference - Rotary Breakfast at Conference Room', 'walk-in', 'event', v_staff, (v_today::text || ' 08:45+02')::timestamptz),
    (NULL, 540, 'Cash', 'RST-SEED-01', NULL, '2× Full English, 1× MYO Style Salad', 'walk-in', 'restaurant', v_staff, ((v_today - 1)::text || ' 12:30+02')::timestamptz),
    (NULL, 210, 'Mobile money', 'BAR-SEED-01', 'Friday Crowd', '6× Mosi Lager, 2× Coke', 'walk-in', 'bar', v_staff, ((v_today - 1)::text || ' 22:15+02')::timestamptz),
    (NULL, 150, 'Cash', 'POS-SEED-01', 'Gift Shop', '2× Curio - Basket', 'walk-in', 'sale', v_staff, ((v_today - 2)::text || ' 13:00+02')::timestamptz);

  -- a voided walk-in for the records views
  INSERT INTO payments (booking_id, amount, method, invoice, guest_name, description, kind, category, recorded_by, recorded_at, voided, void_reason, voided_by)
    VALUES (NULL, 200, 'Mobile money', 'ACT-SEED-VOID', 'Test Entry', '1× Paintball (50 bullets)', 'walk-in', 'activity', v_staff, ((v_today - 4)::text || ' 10:00+02')::timestamptz, true, 'Duplicate entry', v_staff);

  -- settled folio charges on B2 (paid via the 'extra' payment above)
  IF v_b2 IS NOT NULL THEN
  INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
    VALUES (v_b2, 'restaurant', '2× Full English, 1× Soup of the Day', 560,
      '[{"name":"Full English","qty":2,"price":220,"kind":"restaurant"},{"name":"Soup of the Day","qty":1,"price":120,"kind":"restaurant"}]'::jsonb,
      v_staff, ((v_today - 6)::text || ' 08:30+02')::timestamptz);
  INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
    VALUES (v_b2, 'bar', '2× Castle Lite, 1× House Wine', 180,
      '[{"name":"Castle Lite","qty":2,"price":35,"kind":"bar"},{"name":"House Wine (glass)","qty":1,"price":50,"kind":"bar"}]'::jsonb,
      v_staff, ((v_today - 6)::text || ' 20:45+02')::timestamptz);
  END IF;
  -- unpaid bar charge on the departing guest (B4)
  IF v_b4 IS NOT NULL THEN
    INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
      VALUES (v_b4, 'bar', '2× Mosi Lager, 1× Coke', 75,
        '[{"name":"Mosi Lager","qty":2,"price":30,"kind":"bar"},{"name":"Coke","qty":1,"price":15,"kind":"bar"}]'::jsonb,
        v_staff, ((v_today - 1)::text || ' 21:00+02')::timestamptz);
  END IF;

  -- =======================================================================
  -- CONFERENCES + CONFERENCE BILLS
  -- =======================================================================
  -- C1 · ended 5 days ago, bills settled — history
  INSERT INTO conferences (name, venue, event_date, client_name, amount, invoice, notes, created_by, created_at)
    VALUES ('Choir Annual Retreat', 'Farm House', v_today - 5, 'Cathedral Choir', 5350, 'EVT-SEED-01',
      'Keyboard, extra chairs', v_staff, ((v_today - 8)::text || ' 10:00+02')::timestamptz)
    RETURNING id INTO v_c1;
  INSERT INTO conference_bills (conference_id, description, items, amount, settled, payment_invoice, created_by, created_at)
    VALUES (v_c1, '25× Buffet (per person) · Notes: vegetarian ×4',
      '[{"name":"Buffet (per person)","qty":25,"price":200,"kind":"custom"}]'::jsonb,
      5000, true, 'EVT-SEED-01', v_staff, ((v_today - 5)::text || ' 12:00+02')::timestamptz);

  -- C2 · ONGOING multi-day (yesterday → tomorrow) with UNSETTLED bills
  --     → "Unpaid bill" alert + "owes" badge
  INSERT INTO conferences (name, venue, event_date, end_date, client_name, amount, invoice, notes, created_by, created_at)
    VALUES ('HR Team Building', 'Bar & Restaurant', v_today - 1, v_today + 1, 'HR Dept', 80000, 'EVT-SEED-03',
      'Two-day workshop', v_staff, ((v_today - 10)::text || ' 09:00+02')::timestamptz)
    RETURNING id INTO v_c2;
  INSERT INTO conference_bills (conference_id, description, items, amount, created_by, created_at)
    VALUES (v_c2, '30× Buffet lunch',
      '[{"name":"Buffet (per person)","qty":30,"price":200,"kind":"custom"}]'::jsonb,
      6000, v_staff, ((v_today - 1)::text || ' 12:30+02')::timestamptz);
  INSERT INTO conference_bills (conference_id, description, items, amount, created_by, created_at)
    VALUES (v_c2, 'Projector hire', NULL, 1500, v_staff, (v_today::text || ' 09:00+02')::timestamptz);

  -- C3 · upcoming next week
  INSERT INTO conferences (name, venue, event_date, client_name, amount, invoice, created_by, created_at)
    VALUES ('Farmers AGM', 'Conference Room', v_today + 6, 'ZFA Secretariat', 12000, 'EVT-SEED-04',
      v_staff, ((v_today - 3)::text || ' 11:00+02')::timestamptz)
    RETURNING id INTO v_c3;

  -- C4 · today, single-day
  INSERT INTO conferences (name, venue, event_date, client_name, amount, invoice, created_by, created_at)
    VALUES ('Board Meeting', 'Conference Room', v_today, 'NWK Ltd', 3000, 'EVT-SEED-05',
      v_staff, ((v_today - 4)::text || ' 14:00+02')::timestamptz)
    RETURNING id INTO v_c4;

  -- C5 · ENDED 3 days ago but STILL OWES — stays listed until settled,
  --     keeps the alert alive too
  INSERT INTO conferences (name, venue, event_date, client_name, amount, created_by, created_at)
    VALUES ('UNZA Alumni Dinner', 'Bar & Restaurant', v_today - 3, 'UNZA Alumni', 9000,
      v_staff, ((v_today - 12)::text || ' 16:00+02')::timestamptz)
    RETURNING id INTO v_c5;
  INSERT INTO conference_bills (conference_id, description, items, amount, created_by, created_at)
    VALUES (v_c5, '40× Buffet dinner',
      '[{"name":"Buffet (per person)","qty":40,"price":200,"kind":"custom"}]'::jsonb,
      8000, v_staff, ((v_today - 3)::text || ' 19:00+02')::timestamptz);

  -- =======================================================================
  -- RESTAURANT ORDERS (needs a staff user — created_by is NOT NULL)
  -- =======================================================================
  IF v_staff IS NOT NULL THEN
    -- Pending walk-in order placed today
    INSERT INTO payments (booking_id, amount, method, invoice, guest_name, description, kind, category, recorded_by, recorded_at)
      VALUES (NULL, 180, 'Cash', 'FOOD-SEED-01', NULL, '1× Classic Beef Burger, 2× Coke', 'walk-in', 'restaurant', v_staff, (v_today::text || ' 11:45+02')::timestamptz)
      RETURNING id INTO v_pay;
    INSERT INTO restaurant_orders (order_number, invoice, payment_id, items, amount, payment_method, status, created_by, created_at)
      VALUES ('FOOD-SEED-01', 'FOOD-SEED-01', v_pay,
        '[{"name":"Classic Beef Burger","qty":1,"price":150,"kind":"restaurant"},{"name":"Coke","qty":2,"price":15,"kind":"restaurant"}]'::jsonb,
        180, 'Cash', 'pending', v_staff, (v_today::text || ' 11:45+02')::timestamptz);

    -- Served room-folio order on the in-house guest (B5), from yesterday
    IF v_b5 IS NOT NULL THEN
      INSERT INTO charges (booking_id, category, description, amount, items, added_by, created_at)
        VALUES (v_b5, 'restaurant', '2× Grilled Whole Fish, 1× Chips', 490,
          '[{"name":"Grilled Whole Fish","qty":2,"price":230,"kind":"restaurant"},{"name":"Chips","qty":1,"price":30,"kind":"restaurant"}]'::jsonb,
          v_staff, ((v_today - 1)::text || ' 19:30+02')::timestamptz)
        RETURNING id INTO v_chg;
      INSERT INTO restaurant_orders (order_number, invoice, booking_id, charge_id, items, amount, payment_method, status, created_by, created_at, served_by, served_at)
        VALUES ('FOOD-SEED-02', 'INV-SEED-05', v_b5, v_chg,
          '[{"name":"Grilled Whole Fish","qty":2,"price":230,"kind":"restaurant"},{"name":"Chips","qty":1,"price":30,"kind":"restaurant"}]'::jsonb,
          490, 'Room folio', 'served', v_staff, ((v_today - 1)::text || ' 19:30+02')::timestamptz,
          v_staff, ((v_today - 1)::text || ' 20:05+02')::timestamptz);
    END IF;
  END IF;

  -- =======================================================================
  -- HOLDS — one live hold expiring today + one released past hold
  -- =======================================================================
  IF v_r2 IS NOT NULL THEN
    INSERT INTO holds (room_id, starts_at, ends_at, note, expires_at, set_by, released)
      VALUES (v_r2, (v_today::text || ' 08:00+02')::timestamptz, ((v_today + 1)::text || ' 10:00+02')::timestamptz,
        'Deep clean after checkout', (v_today::text || ' 18:00+02')::timestamptz, v_staff, false);
  END IF;
  IF v_r6 IS NOT NULL THEN
    INSERT INTO holds (room_id, starts_at, ends_at, note, expires_at, set_by, released)
      VALUES (v_r6, ((v_today - 4)::text || ' 08:00+02')::timestamptz, ((v_today - 2)::text || ' 10:00+02')::timestamptz,
        'Plumbing repair', ((v_today - 4)::text || ' 18:00+02')::timestamptz, v_staff, true);
  END IF;

  -- =======================================================================
  -- NOTIFICATIONS + ACTIVITY LOG history
  -- =======================================================================
  IF v_b5 IS NOT NULL THEN
    INSERT INTO notifications (message, booking_id, is_read, at) VALUES
      ('Balance alert: Mwansa Kunda owes K2,015 in extras', v_b5, false, ((v_today - 1)::text || ' 21:35+02')::timestamptz),
      ('Mwansa Kunda checked in to Room ' || v_r5, v_b5, true, ((v_today - 1)::text || ' 17:20+02')::timestamptz);
  END IF;

  INSERT INTO activity_log (user_id, action, booking_id, at) VALUES
    (v_staff, 'booking created: Chanda Bwalya · rooms 1 — by Seed', v_b1, ((v_today - 16)::text || ' 11:20+02')::timestamptz),
    (v_staff, 'checked in: Chanda Bwalya · Room 1 — by Seed', v_b1, ((v_today - 14)::text || ' 16:05+02')::timestamptz),
    (v_staff, 'payment: INV-SEED-02 · K3,000 — Mutinta Phiri · Bank transfer — by Seed', v_b2, ((v_today - 7)::text || ' 09:15+02')::timestamptz),
    (v_staff, 'charge added: restaurant · K560 — 2× Full English, 1× Soup of the Day — by Seed', v_b2, ((v_today - 6)::text || ' 08:30+02')::timestamptz),
    (v_staff, 'payment: EVT-SEED-01 · K5,350 — Cathedral Choir · Conference - Choir Annual Retreat — by Seed', NULL, ((v_today - 5)::text || ' 15:00+02')::timestamptz),
    (v_staff, 'checked out: Peter Tembo · Room 3 — by Seed', v_b3, (v_today::text || ' 09:30+02')::timestamptz),
    (v_staff, 'payment: ACT-SEED-02 · K1,000 — Mutale Kids Party · Mobile money — by Seed', NULL, ((v_today - 1)::text || ' 15:00+02')::timestamptz),
    (v_staff, 'conference bill: K6,000 — 30× Buffet lunch — by Seed', NULL, ((v_today - 1)::text || ' 12:30+02')::timestamptz),
    (v_staff, 'food order created: FOOD-SEED-01 · 1× Classic Beef Burger, 2× Coke · K180 — by Seed', NULL, (v_today::text || ' 11:45+02')::timestamptz),
    (v_staff, 'checked in: Mwansa Kunda · Room 5 — by Seed', v_b5, ((v_today - 1)::text || ' 17:15+02')::timestamptz);

  -- =======================================================================
  -- SAFETY SEEDS — master data, idempotent (skip if already present)
  -- =======================================================================
  INSERT INTO services (name, category, price) VALUES
    ('Swimming — Adult', 'activity', 100), ('Swimming — Child', 'activity', 50),
    ('Paintball (50 bullets)', 'activity', 200),
    ('Obstacle Course — Adult', 'activity', 100), ('Obstacle Course — Child', 'activity', 50),
    ('Ostrich Feeding', 'activity', 30), ('Canoeing', 'activity', 50),
    ('Quad Bike Rides — Adult', 'activity', 150), ('Quad Bike Rides — Child', 'activity', 110),
    ('Conference Room Hire', 'event', 500), ('Buffet (per person)', 'event', 200),
    ('PA System', 'event', 350), ('Projector Hire', 'event', 400)
  ON CONFLICT DO NOTHING;

  INSERT INTO menu_items (name, section, price) VALUES
    ('Mosi Lager', 'bar', 30), ('Castle Lite', 'bar', 35), ('Savanna Dry', 'bar', 40),
    ('Coke', 'bar', 15), ('Fanta', 'bar', 15), ('Sprite', 'bar', 15),
    ('Mineral Water', 'bar', 10), ('Juice', 'bar', 20),
    ('Jameson (tot)', 'bar', 45), ('House Wine (glass)', 'bar', 50)
  ON CONFLICT DO NOTHING;
END $$;

-- Quick verification query — row counts per table after seeding:
SELECT
  (SELECT count(*) FROM bookings)        AS bookings,
  (SELECT count(*) FROM stays)           AS stays,
  (SELECT count(*) FROM payments)        AS payments,
  (SELECT count(*) FROM charges)         AS charges,
  (SELECT count(*) FROM conferences)     AS conferences,
  (SELECT count(*) FROM conference_bills) AS conference_bills,
  (SELECT count(*) FROM restaurant_orders) AS restaurant_orders,
  (SELECT count(*) FROM holds)           AS holds,
  (SELECT count(*) FROM notifications)   AS notifications,
  (SELECT count(*) FROM activity_log)    AS activity_log;

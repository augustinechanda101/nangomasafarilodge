-- Run once in the Supabase SQL editor to enable a single booking with rooms
-- selected from more than one lodge.
CREATE OR REPLACE FUNCTION create_booking_across_locations(
  p_room_ids          INT[],
  p_guest_name        TEXT,
  p_guest_phone       TEXT,
  p_expected_arrival  TIMESTAMPTZ,
  p_nights            INT,
  p_amount            NUMERIC,
  p_method            TEXT,
  p_reference         TEXT,
  p_invoice           TEXT,
  p_created_by        TEXT
) RETURNS JSON
LANGUAGE plpgsql
AS $$
DECLARE
  v_booking_id    INT;
  v_invoice       TEXT;
  v_room_id       INT;
  v_room_number   TEXT;
  v_location_name TEXT;
  v_housekeeping  TEXT;
  v_checkout      TIMESTAMPTZ;
  v_room_labels   TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF p_room_ids IS NULL OR cardinality(p_room_ids) = 0 THEN
    RETURN json_build_object('error', 'Select at least one room');
  END IF;

  v_invoice := COALESCE(
    NULLIF(p_invoice, ''),
    'INV-' || to_char(now() AT TIME ZONE 'Africa/Lusaka', 'YYMMDD') || '-' || floor(random() * 9000 + 1000)::int
  );
  v_checkout := ((p_expected_arrival AT TIME ZONE 'Africa/Lusaka')::date + p_nights)::timestamp
                AT TIME ZONE 'Africa/Lusaka' + interval '10 hours';

  INSERT INTO bookings (invoice, guest_name, guest_phone, expected_arrival, checkout_at, status)
  VALUES (v_invoice, p_guest_name, p_guest_phone, p_expected_arrival, v_checkout, 'booked')
  RETURNING id INTO v_booking_id;

  FOREACH v_room_id IN ARRAY p_room_ids LOOP
    SELECT r.number, l.name, r.housekeeping
      INTO v_room_number, v_location_name, v_housekeeping
    FROM rooms r
    JOIN locations l ON l.id = r.location_id
    WHERE r.id = v_room_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Room ID % was not found', v_room_id;
    END IF;
    IF v_housekeeping <> 'ready' THEN
      RAISE EXCEPTION 'Room % at % is not ready', v_room_number, v_location_name;
    END IF;

    INSERT INTO stays (booking_id, room_id, starts_at, ends_at)
    VALUES (v_booking_id, v_room_id, p_expected_arrival, v_checkout);
    v_room_labels := array_append(v_room_labels, v_location_name || ' ' || v_room_number);
  END LOOP;

  IF p_amount IS NOT NULL AND p_amount > 0 THEN
    INSERT INTO payments (booking_id, amount, method, reference, invoice)
    VALUES (v_booking_id, p_amount, p_method, p_reference, v_invoice);
  END IF;

  INSERT INTO activity_log (user_id, action, booking_id)
  VALUES (
    auth.uid(),
    'booking created: ' || p_guest_name || ' · rooms ' || array_to_string(v_room_labels, ', ')
      || COALESCE(' — by ' || NULLIF(p_created_by, ''), ''),
    v_booking_id
  );

  RETURN json_build_object('booking_id', v_booking_id, 'invoice', v_invoice);
EXCEPTION
  WHEN exclusion_violation THEN
    RETURN json_build_object('error', 'One of the selected rooms is already booked for those dates');
END;
$$;

-- Run this once in the Supabase SQL editor.
-- Room billing: folio charges on in-house guests, menu items, services
-- (activities + events & conference), walk-in payments, and the
-- combined Bar & Restaurant staff role ('restaurant').

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Bar & Restaurant role ('restaurant' = one combined bar & kitchen role)
--    ADD COLUMN IF NOT EXISTS guards against schema drift — the live table
--    may predate schema.sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS role       TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status     TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'reception';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('staff','reception','gm','restaurant'));

-- 2. Menu items — the restaurant/bar price list (managed by bar & restaurant staff)
CREATE TABLE IF NOT EXISTS menu_items (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  section    TEXT NOT NULL CHECK (section IN ('restaurant','bar')),
  price      NUMERIC(10,2) NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, section)
);

-- 3. Services — activities + events & conference (managed by reception)
CREATE TABLE IF NOT EXISTS services (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL CHECK (category IN ('activity','event')),
  price      NUMERIC(10,2) NOT NULL,
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, category)
);

-- If the tables already existed (created without the unique constraints by an
-- earlier run), add the constraints now so the seeds below stay idempotent
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'menu_items_name_section_key') THEN
    BEGIN
      ALTER TABLE menu_items ADD CONSTRAINT menu_items_name_section_key UNIQUE (name, section);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_name_category_key') THEN
    BEGIN
      ALTER TABLE services ADD CONSTRAINT services_name_category_key UNIQUE (name, category);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$;

-- 4. Charges — bills attached to in-house bookings
CREATE TABLE IF NOT EXISTS charges (
  id          SERIAL PRIMARY KEY,
  booking_id  INT NOT NULL REFERENCES bookings(id),
  category    TEXT NOT NULL CHECK (category IN ('restaurant','bar','activity','event')),
  description TEXT NOT NULL,
  amount      NUMERIC(10,2) NOT NULL,
  items       JSONB,
  added_by    UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided      BOOLEAN NOT NULL DEFAULT false,
  void_reason TEXT,
  voided_by   UUID REFERENCES users(id),
  voided_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS charges_booking_idx ON charges (booking_id);

-- 5. Payments: walk-in clients (nullable booking) + payer name + description + kind
--    kind 'room'    = payment taken at booking creation (existing behaviour)
--    kind 'extra'   = settlement of room charges (cash-in, not new revenue)
--    kind 'walk-in' = activity/event payment by a client with no booking (revenue)
ALTER TABLE payments ALTER COLUMN booking_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS guest_name  TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS kind        TEXT NOT NULL DEFAULT 'room';
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_kind_check;
ALTER TABLE payments ADD CONSTRAINT payments_kind_check
  CHECK (kind IN ('room','extra','walk-in'));

-- 6. RLS — same permissive MVP pattern as the other tables
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE services   ENABLE ROW LEVEL SECURITY;
ALTER TABLE charges    ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mvp read menu"       ON menu_items;
DROP POLICY IF EXISTS "mvp write menu"      ON menu_items;
DROP POLICY IF EXISTS "mvp update menu"     ON menu_items;
CREATE POLICY "mvp read menu"       ON menu_items FOR SELECT USING (true);
CREATE POLICY "mvp write menu"      ON menu_items FOR INSERT WITH CHECK (true);
CREATE POLICY "mvp update menu"     ON menu_items FOR UPDATE USING (true);

DROP POLICY IF EXISTS "mvp read services"   ON services;
DROP POLICY IF EXISTS "mvp write services"  ON services;
DROP POLICY IF EXISTS "mvp update services" ON services;
CREATE POLICY "mvp read services"   ON services FOR SELECT USING (true);
CREATE POLICY "mvp write services"  ON services FOR INSERT WITH CHECK (true);
CREATE POLICY "mvp update services" ON services FOR UPDATE USING (true);

DROP POLICY IF EXISTS "mvp read charges"    ON charges;
DROP POLICY IF EXISTS "mvp write charges"   ON charges;
DROP POLICY IF EXISTS "mvp update charges"  ON charges;
CREATE POLICY "mvp read charges"    ON charges FOR SELECT USING (true);
CREATE POLICY "mvp write charges"   ON charges FOR INSERT WITH CHECK (true);
CREATE POLICY "mvp update charges"  ON charges FOR UPDATE USING (true);

-- 7. Live updates for the reception desk (balances appear instantly)
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE charges;
  EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE payments;
  EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE bookings;
  EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
  END;
END $$;

-- 8. create_staff accepts the 'restaurant' role
CREATE OR REPLACE FUNCTION create_staff(
  p_name       TEXT,
  p_email      TEXT,
  p_password   TEXT,
  p_role       TEXT,
  p_department TEXT DEFAULT NULL
) RETURNS JSON
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_id   UUID;
  v_dept TEXT;
  v_role TEXT;
BEGIN
  -- Only management accounts may add staff (role lives on users, with auth
  -- metadata as fallback — mirrors the app's own login logic)
  SELECT COALESCE(
           (SELECT role FROM users WHERE id = auth.uid()),
           (SELECT raw_user_meta_data->>'role' FROM auth.users WHERE id = auth.uid()),
           '')
    INTO v_role;
  IF v_role <> 'gm' THEN
    RETURN json_build_object('error', 'Only management can add staff');
  END IF;

  IF p_role NOT IN ('staff','reception','gm','restaurant') THEN
    RETURN json_build_object('error', 'Invalid role');
  END IF;
  IF length(p_password) < 6 THEN
    RETURN json_build_object('error', 'Password must be at least 6 characters');
  END IF;

  v_dept := COALESCE(p_department, CASE p_role WHEN 'gm' THEN 'management' ELSE p_role END);

  IF EXISTS (SELECT 1 FROM auth.users WHERE email = lower(p_email)) THEN
    RETURN json_build_object('error', 'An account with that email already exists');
  END IF;

  -- auth.users shape varies by GoTrue version — 'role' only exists on older
  -- projects, so the INSERT adapts to whatever columns are really there
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'role') THEN
    EXECUTE $q$INSERT INTO auth.users (
                instance_id, id, aud, role, email, encrypted_password,
                confirmation_token, email_change, email_change_token_new, recovery_token,
                email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
              ) VALUES (
                '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
                $1, crypt($2, gen_salt('bf')), '', '', '', '', now(), $3, $4, now(), now()
              ) RETURNING id$q$
    INTO v_id
    USING lower(p_email), p_password,
          '{"provider":"email","providers":["email"]}'::jsonb,
          json_build_object('name', p_name, 'role', p_role)::jsonb;
  ELSE
    EXECUTE $q$INSERT INTO auth.users (
                instance_id, id, aud, email, encrypted_password,
                confirmation_token, email_change, email_change_token_new, recovery_token,
                email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
              ) VALUES (
                '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
                $1, crypt($2, gen_salt('bf')), '', '', '', '', now(), $3, $4, now(), now()
              ) RETURNING id$q$
    INTO v_id
    USING lower(p_email), p_password,
          '{"provider":"email","providers":["email"]}'::jsonb,
          json_build_object('name', p_name, 'role', p_role)::jsonb;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'id' AND data_type = 'text'
  ) THEN
    EXECUTE 'INSERT INTO auth.identities
               (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
             VALUES (gen_random_uuid()::text, $1, $2, $3, ''email'', now(), now(), now())'
    USING v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', lower(p_email), 'email_verified', true, 'phone_verified', false)::jsonb;
  ELSE
    EXECUTE 'INSERT INTO auth.identities
               (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, $2, $3, ''email'', now(), now(), now())'
    USING v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', lower(p_email), 'email_verified', true, 'phone_verified', false)::jsonb;
  END IF;

  INSERT INTO users (id, name, email, role, status, department)
  VALUES (v_id, p_name, lower(p_email), p_role, 'approved', v_dept);

  INSERT INTO activity_log (user_id, action)
  VALUES (auth.uid(), 'staff added: ' || p_name || ' (' || v_dept || ') — by ' || (SELECT name FROM users WHERE id = auth.uid()));

  RETURN json_build_object('id', v_id);
EXCEPTION
  WHEN OTHERS THEN
    RETURN json_build_object('error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION create_staff(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 9. Seed the restaurant menu from the lodge menu (prices best-effort —
--    bar & restaurant staff verify and edit from their portal)
INSERT INTO menu_items (name, section, price) VALUES
  -- Starters
  ('Soup of the Day', 'restaurant', 120),
  ('Spicy Gizzards', 'restaurant', 120),
  ('Cream Chicken Livers', 'restaurant', 130),
  ('Asian City', 'restaurant', 150),
  ('Nangoma Poultry', 'restaurant', 200),
  ('Flame-Grilled Quarter Chicken', 'restaurant', 250),
  ('Traditional Village Chicken', 'restaurant', 180),
  ('Honey-Glazed Winglets', 'restaurant', 180),
  ('Signature Chicken Wings (Full)', 'restaurant', 190),
  ('Golden Drumsticks', 'restaurant', 150),
  ('Sizzling Chicken Stir-Fry', 'restaurant', 220),
  ('Pan-Roasted Quails (Pair)', 'restaurant', 220),
  ('Crispy Chicken Schnitzel', 'restaurant', 250),
  -- Wraps
  ('Savory Chicken Wrap', 'restaurant', 170),
  ('Grilled Beef Wrap', 'restaurant', 180),
  ('Fresh Garden Veggie Wrap', 'restaurant', 110),
  -- Grills & Stews
  ('Grilled Hungarian Sausage', 'restaurant', 110),
  ('Traditional Boerewors', 'restaurant', 230),
  ('Flame-Grilled Pork Chops', 'restaurant', 200),
  ('Hearty Beef Stew', 'restaurant', 180),
  ('Grilled T-Bone Steak', 'restaurant', 280),
  ('Prime Rump Steak', 'restaurant', 280),
  ('Nangoma Special Chuck', 'restaurant', 230),
  ('Ladies'' Sticky Pork Rib Rack (350g)', 'restaurant', 280),
  ('Gents'' Sticky Pork Rib Rack (500g)', 'restaurant', 460),
  -- Artisan Pastas
  ('Nangoma Spaghetti Bolognese', 'restaurant', 250),
  ('Creamy Chicken Alfredo', 'restaurant', 210),
  ('Classic Bacon Carbonara', 'restaurant', 250),
  -- Gourmet Burgers
  ('Classic Beef Burger', 'restaurant', 150),
  ('Crispy or Grilled Chicken Burger', 'restaurant', 150),
  ('Savory Garden Veggie Burger', 'restaurant', 130),
  -- Platters & Baskets
  ('Basket One', 'restaurant', 550),
  ('Basket Two', 'restaurant', 730),
  ('The Ultimate Feast (Basket Three)', 'restaurant', 900),
  ('King''s Platter', 'restaurant', 1200),
  -- Fresh Catch
  ('Grilled Whole Fish', 'restaurant', 230),
  ('Herbed Fish en Papillote', 'restaurant', 260),
  ('Pan-Seared Fish Fillet', 'restaurant', 250),
  -- Stone-Baked Pizzas
  ('Feast of Savory Pizza', 'restaurant', 250),
  ('Garden Vegetarian Pizza', 'restaurant', 200),
  ('Classic Margherita', 'restaurant', 180),
  -- Fresh Salads
  ('Classic Greek Salad', 'restaurant', 100),
  ('Grilled Chicken Salad', 'restaurant', 120),
  ('Hearty Pasta Salad', 'restaurant', 120),
  ('MYO Style Salad', 'restaurant', 100),
  -- Breakfast
  ('Full English', 'restaurant', 220),
  ('Nangoma Breakfast', 'restaurant', 250),
  ('Classic Toast & Eggs', 'restaurant', 250),
  -- Sandwiches
  ('Nangoma Interclub', 'restaurant', 250),
  ('Steak Sandwich', 'restaurant', 150),
  ('Tomato & Cheese Sandwich', 'restaurant', 120),
  -- One Pot Dish
  ('Asian Fried Rice', 'restaurant', 120),
  ('Winter Stew', 'restaurant', 120),
  ('Mac & Cheese', 'restaurant', 120),
  ('Paper Bag Goat', 'restaurant', 200)
ON CONFLICT DO NOTHING;

-- 10. Seed activities (events & conference starts empty — reception adds them)
INSERT INTO services (name, category, price) VALUES
  ('Swimming — Adult', 'activity', 100),
  ('Swimming — Child', 'activity', 50),
  ('Paintball (50 bullets)', 'activity', 200),
  ('Obstacle Course — Adult', 'activity', 100),
  ('Obstacle Course — Child', 'activity', 50),
  ('Ostrich Feeding', 'activity', 30),
  ('Canoeing', 'activity', 50),
  ('Quad Bike Rides — Adult', 'activity', 150),
  ('Quad Bike Rides — Child', 'activity', 110)
ON CONFLICT DO NOTHING;

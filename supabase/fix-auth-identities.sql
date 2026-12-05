-- Fixes "Database error querying schema" on sign-in.
-- Manually created users need a matching auth.identities row; without it
-- password login fails on current GoTrue versions.
-- pgcrypto functions may live in Supabase's extensions schema.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- For email identities, provider_id must be the auth.users UUID as text,
-- not the email address.
DO $$
DECLARE
  r RECORD;
  v_id_is_text boolean;
BEGIN
  SELECT data_type = 'text' INTO v_id_is_text
  FROM information_schema.columns
  WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'id';

  FOR r IN
    SELECT u.id, u.email FROM auth.users u
    WHERE NOT EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = u.id)
  LOOP
    IF v_id_is_text THEN
      INSERT INTO auth.identities
        (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      VALUES
        (gen_random_uuid()::text, r.id, r.id::text,
         jsonb_build_object('sub', r.id::text, 'email', r.email, 'email_verified', true, 'phone_verified', false),
         'email', now(), now(), now());
    ELSE
      INSERT INTO auth.identities
        (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      VALUES
        (gen_random_uuid(), r.id, r.id::text,
         jsonb_build_object('sub', r.id::text, 'email', r.email, 'email_verified', true, 'phone_verified', false),
         'email', now(), now(), now());
    END IF;
  END LOOP;
END $$;

-- Repair malformed email identities created by the previous script version.
UPDATE auth.identities i
SET provider_id = u.id::text
FROM auth.users u
WHERE i.user_id = u.id
  AND i.provider = 'email'
  AND i.provider_id <> u.id::text;

-- GoTrue expects these token fields to be empty strings, not NULL, when it
-- scans auth.users during password sign-in. Direct SQL-created users can
-- otherwise fail with "Database error querying schema".
UPDATE auth.users
SET confirmation_token = COALESCE(confirmation_token, ''),
    email_change = COALESCE(email_change, ''),
    email_change_token_new = COALESCE(email_change_token_new, ''),
    recovery_token = COALESCE(recovery_token, '')
WHERE confirmation_token IS NULL
   OR email_change IS NULL
   OR email_change_token_new IS NULL
   OR recovery_token IS NULL;

-- Patch create_staff so every NEW staff account gets a valid identity row.
CREATE OR REPLACE FUNCTION create_staff(
  p_name TEXT, p_email TEXT, p_password TEXT, p_role TEXT, p_department TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions
AS $$
DECLARE
  v_id UUID;
  v_dept TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE id = auth.uid() AND (role = 'gm' OR status = 'approved' AND department = 'management')
    UNION ALL
    SELECT 1 FROM auth.users WHERE id = auth.uid() AND raw_user_meta_data->>'role' = 'gm'
  ) THEN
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

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'role'
  ) THEN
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

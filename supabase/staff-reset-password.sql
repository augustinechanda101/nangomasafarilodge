-- Run this once in the Supabase SQL editor.
-- GM-only password reset: when a staff member forgets their password,
-- management resets the account back to the default from the Staff tab.

CREATE OR REPLACE FUNCTION reset_staff_password(
  p_id       UUID,
  p_password TEXT
) RETURNS JSON
SECURITY DEFINER
LANGUAGE plpgsql
AS $$
DECLARE
  v_name TEXT;
BEGIN
  -- Only management accounts may reset passwords
  IF COALESCE((SELECT role FROM users WHERE id = auth.uid()), '') <> 'gm' THEN
    RETURN json_build_object('error', 'Only management can reset passwords');
  END IF;

  IF length(p_password) < 6 THEN
    RETURN json_build_object('error', 'Password must be at least 6 characters');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_id) THEN
    RETURN json_build_object('error', 'No account with that id');
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = p_id;

  -- Kill every existing session: after a reset everyone must sign in fresh
  DELETE FROM auth.refresh_tokens WHERE user_id = p_id;

  SELECT name INTO v_name FROM users WHERE id = p_id;

  INSERT INTO activity_log (user_id, action)
  VALUES (auth.uid(), 'password reset: ' || COALESCE(v_name, p_id::text) || ' — by ' || (SELECT name FROM users WHERE id = auth.uid()));

  RETURN json_build_object('id', p_id);
EXCEPTION
  WHEN OTHERS THEN
    RETURN json_build_object('error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION reset_staff_password(UUID, TEXT) TO authenticated;

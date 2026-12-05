-- Food order tickets for the Bar & Restaurant portal.
-- Run once in the lodge Supabase project's SQL editor.

CREATE TABLE IF NOT EXISTS public.restaurant_orders (
  id             BIGSERIAL PRIMARY KEY,
  order_number   TEXT NOT NULL UNIQUE,
  invoice        TEXT NOT NULL,
  booking_id     INTEGER REFERENCES public.bookings(id),
  payment_id     INTEGER REFERENCES public.payments(id),
  charge_id      INTEGER REFERENCES public.charges(id),
  items          JSONB NOT NULL,
  amount         NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','served')),
  created_by     UUID NOT NULL REFERENCES public.users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  served_by      UUID REFERENCES public.users(id),
  served_at      TIMESTAMPTZ,
  CHECK (
    (booking_id IS NULL AND payment_id IS NOT NULL AND charge_id IS NULL)
    OR
    (booking_id IS NOT NULL AND payment_id IS NULL AND charge_id IS NOT NULL)
  ),
  CHECK (
    (status = 'pending' AND served_by IS NULL AND served_at IS NULL)
    OR
    (status = 'served' AND served_by IS NOT NULL AND served_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS restaurant_orders_status_created_idx
  ON public.restaurant_orders (status, created_at DESC);

ALTER TABLE public.restaurant_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff read restaurant orders" ON public.restaurant_orders;
CREATE POLICY "staff read restaurant orders"
  ON public.restaurant_orders FOR SELECT TO authenticated USING (true);

GRANT SELECT ON public.restaurant_orders TO authenticated;

CREATE OR REPLACE FUNCTION public.create_restaurant_food_order(
  p_items JSONB,
  p_method TEXT,
  p_booking_id INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_line JSONB;
  v_menu_id INTEGER;
  v_qty INTEGER;
  v_name TEXT;
  v_price NUMERIC(10,2);
  v_items JSONB := '[]'::jsonb;
  v_amount NUMERIC(10,2) := 0;
  v_description TEXT := '';
  v_order_number TEXT;
  v_invoice TEXT;
  v_payment_id INTEGER;
  v_charge_id INTEGER;
  v_order_id BIGINT;
  v_booking_guest TEXT;
  v_payment_method TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid()
      AND status = 'approved'
      AND role IN ('restaurant','reception','gm')
  ) THEN
    RETURN jsonb_build_object('error', 'You are not allowed to create food orders');
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('error', 'Add at least one food item');
  END IF;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    BEGIN
      v_menu_id := (v_line->>'id')::INTEGER;
      v_qty := (v_line->>'qty')::INTEGER;
    EXCEPTION WHEN OTHERS THEN
      RETURN jsonb_build_object('error', 'Invalid food item or quantity');
    END;
    IF v_qty IS NULL OR v_qty < 1 THEN
      RETURN jsonb_build_object('error', 'Food item quantities must be at least one');
    END IF;

    SELECT name, price INTO v_name, v_price
    FROM public.menu_items
    WHERE id = v_menu_id AND section = 'restaurant' AND active = true;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'A selected food item is no longer available');
    END IF;

    v_amount := v_amount + (v_price * v_qty);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', v_menu_id,
      'name', v_name,
      'qty', v_qty,
      'price', v_price,
      'kind', 'restaurant'
    ));
    v_description := concat_ws(', ', NULLIF(v_description, ''), v_qty || '× ' || v_name || ' (restaurant)');
  END LOOP;

  IF v_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Food order total must be greater than zero');
  END IF;

  v_order_number := 'FOOD-' ||
    to_char(now() AT TIME ZONE 'Africa/Lusaka', 'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  IF p_booking_id IS NULL THEN
    IF NULLIF(trim(p_method), '') IS NULL THEN
      RETURN jsonb_build_object('error', 'Choose a payment method');
    END IF;
    v_invoice := v_order_number;
    v_payment_method := trim(p_method);
    INSERT INTO public.payments (
      booking_id, amount, method, invoice, guest_name, description, kind, recorded_by, category
    ) VALUES (
      NULL, v_amount, v_payment_method, v_invoice, NULL, v_description, 'walk-in', auth.uid(), 'restaurant'
    ) RETURNING id INTO v_payment_id;
  ELSE
    SELECT guest_name, invoice INTO v_booking_guest, v_invoice
    FROM public.bookings
    WHERE id = p_booking_id AND status = 'checked_in';
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'The selected guest is no longer checked in');
    END IF;
    v_invoice := COALESCE(v_invoice, v_order_number);
    v_payment_method := 'Room folio';
    INSERT INTO public.charges (
      booking_id, category, description, amount, items, added_by
    ) VALUES (
      p_booking_id, 'restaurant', v_description, v_amount, v_items, auth.uid()
    ) RETURNING id INTO v_charge_id;
  END IF;

  INSERT INTO public.restaurant_orders (
    order_number, invoice, booking_id, payment_id, charge_id, items,
    amount, payment_method, status, created_by
  ) VALUES (
    v_order_number, v_invoice, p_booking_id, v_payment_id, v_charge_id, v_items,
    v_amount, v_payment_method, 'pending', auth.uid()
  ) RETURNING id INTO v_order_id;

  INSERT INTO public.activity_log (user_id, action, booking_id)
  VALUES (
    auth.uid(),
    'food order created: ' || v_order_number || ' · ' || v_description || ' · K' || v_amount,
    p_booking_id
  );

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'invoice', v_invoice,
    'amount', v_amount,
    'items', v_items,
    'status', 'pending'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_restaurant_order_served(p_order_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order_number TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid()
      AND status = 'approved'
      AND role IN ('restaurant','reception','gm')
  ) THEN
    RETURN jsonb_build_object('error', 'You are not allowed to update food orders');
  END IF;

  UPDATE public.restaurant_orders
  SET status = 'served', served_by = auth.uid(), served_at = now()
  WHERE id = p_order_id AND status = 'pending'
  RETURNING order_number INTO v_order_number;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Order is not pending or could not be found');
  END IF;

  INSERT INTO public.activity_log (user_id, action)
  VALUES (auth.uid(), 'food order served: ' || v_order_number);

  RETURN jsonb_build_object('order_number', v_order_number, 'status', 'served');
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_restaurant_food_order(JSONB, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_restaurant_order_served(BIGINT) TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.restaurant_orders;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;

-- Make the RPC visible to PostgREST immediately after applying this migration.
NOTIFY pgrst, 'reload schema';

-- Run this once in the Supabase SQL editor.
-- payments.category records which desk a walk-in payment belongs to
-- ('activity' | 'event' | 'restaurant' | 'bar' | 'sale'). Until now the app
-- guessed the desk from the invoice prefix (ACT-/EVT-/POS-/FOOD-…), which
-- breaks when reception types a custom invoice number. NULL = not a
-- walk-in sale (room bookings, extras settlements) or a legacy row whose
-- invoice prefix didn't match.

ALTER TABLE payments ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_category_check;
ALTER TABLE payments ADD CONSTRAINT payments_category_check
  CHECK (category IN ('activity','event','restaurant','bar','sale'));

-- Backfill existing walk-in rows from their invoice prefix
UPDATE payments SET category = CASE
  WHEN invoice LIKE 'ACT-%' THEN 'activity'
  WHEN invoice LIKE 'EVT-%' THEN 'event'
  WHEN invoice LIKE 'RST-%' THEN 'restaurant'
  WHEN invoice LIKE 'BAR-%' THEN 'bar'
  WHEN invoice LIKE 'FOOD-%' THEN 'restaurant'
  WHEN invoice LIKE 'POS-%' THEN 'sale'
END
WHERE kind = 'walk-in' AND category IS NULL;

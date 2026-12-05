// One-shot: replicate fetchVacancyData's queries.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
const getUrl = (name) => {
  const line = env.split(/\r?\n/).find((l) => l.startsWith(name + '='));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : undefined;
};

const supabase = createClient(getUrl('VITE_SUPABASE_URL'), getUrl('VITE_SUPABASE_ANON_KEY'));

const [roomsRes, bookingsRes] = await Promise.all([
  supabase.from('rooms').select('id, number, housekeeping, locations ( name )'),
  supabase
    .from('bookings')
    .select('stays (room_id, starts_at, ends_at)')
    .neq('status', 'cancelled'),
]);
console.log('rooms error:', roomsRes.error?.message ?? 'none', `(${roomsRes.data?.length ?? 0} rooms)`);
console.log('bookings error:', bookingsRes.error?.message ?? 'none', `(${bookingsRes.data?.length ?? 0} bookings)`);
const stays = (bookingsRes.data ?? []).flatMap((b) => b.stays ?? []);
console.log('total stays:', stays.length);

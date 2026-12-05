import { supabase } from './supabase';
import type {
  AlertItem, BillLine, BookingDraft, BookingFolio, BookingRecord, Charge, ChargeCategory,
  GridBar, GridRoom, InHouseGuest, Kpi, LogEvent, MenuItem, RevenuePoint, RoomBlock, Service,
} from './staffTypes';

export interface LocationWithRooms {
  id: number;
  name: string;
  rooms: GridRoom[];
}

const DAY_MS = 86_400_000;

// Booking dates are Africa/Lusaka dates — used to reject past arrivals
const todayLusakaISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });

// PostgREST returns many-to-one embeds (stay→room, room→location, log→user)
// as single OBJECTS, not arrays — handle both shapes defensively
const firstOf = <T,>(v: T[] | T | null | undefined): T | undefined =>
  Array.isArray(v) ? v[0] : (v ?? undefined);

// Fetch locations with their rooms, mapped to the UI's GridRoom shape
export async function fetchLocationsWithRooms(): Promise<LocationWithRooms[]> {
  await releaseExpiredBlocks().catch(() => {});
  const [res, holdsRes] = await Promise.all([
    supabase
      .from('locations')
      .select('id, name, rooms (id, number, type, nightly_rate, housekeeping)')
      .order('id'),
    supabase.from('holds').select('room_id, starts_at, ends_at, note').eq('released', false),
  ]);
  const { data, error } = res;
  if (error) throw error;
  const blocksByRoom = new Map<number, RoomBlock[]>();
  for (const h of (holdsRes.data ?? []) as { room_id: number; starts_at: string; ends_at: string; note: string | null }[]) {
    const note = h.note ?? '';
    const blk: RoomBlock = {
      starts_at: h.starts_at,
      ends_at: h.ends_at,
      state: note.startsWith('block:') ? note.slice(6) : 'hold',
    };
    blocksByRoom.set(h.room_id, [...(blocksByRoom.get(h.room_id) ?? []), blk]);
  }
  return (data ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    rooms: (l.rooms ?? [])
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
      .map((r) => ({
        id: r.id,
        name: r.number,
        state: r.housekeeping === 'ready' ? 'Available' : r.housekeeping,
        type: r.type ?? undefined,
        rate: Number(r.nightly_rate) || undefined,
        location: l.name,
        blocks: blocksByRoom.get(r.id),
      })),
  }));
}

// Currently signed-in staff member — stamped onto every activity log entry
let currentUser: { id: string; name: string } | null = null;
export function setCurrentUser(u: { id: string; name: string } | null) {
  currentUser = u;
}

// Ping live panels (activity/logs) that new entries exist
const pingActivity = () => window.dispatchEvent(new Event('nangoma-activity-changed'));

// Create a booking via the atomic DB function (booking + stays + payment + log)
export async function createBooking(
  locationId: number,
  draft: BookingDraft,
): Promise<{ booking_id: number; invoice: string } | { error: string }> {
  if (draft.arrival < todayLusakaISO()) return { error: 'Arrival date cannot be in the past' };
  const arrival = new Date(draft.arrival + 'T' + (draft.arrivalTime || '14:00'));
  const { data, error } = await supabase.rpc('create_booking', {
    p_location_id: locationId,
    p_room_numbers: draft.rooms,
    p_guest_name: draft.guestName,
    p_guest_phone: draft.phone,
    p_expected_arrival: arrival.toISOString(),
    p_nights: draft.nights,
    p_amount: Number(draft.amount) || 0,
    p_method: draft.method,
    p_reference: draft.reference || null,
    p_invoice: draft.invoice || null,
    p_created_by: currentUser?.name ?? null,
  });
  if (error) return { error: error.message };
  pingActivity();
  return data;
}

export async function createBookingAcrossLocations(
  roomIds: number[],
  draft: Omit<BookingDraft, 'location' | 'rooms'>,
): Promise<{ booking_id: number; invoice: string } | { error: string }> {
  if (draft.arrival < todayLusakaISO()) return { error: 'Arrival date cannot be in the past' };
  const arrival = new Date(draft.arrival + 'T' + (draft.arrivalTime || '14:00'));
  const { data, error } = await supabase.rpc('create_booking_across_locations', {
    p_room_ids: roomIds,
    p_guest_name: draft.guestName,
    p_guest_phone: draft.phone,
    p_expected_arrival: arrival.toISOString(),
    p_nights: draft.nights,
    p_amount: Number(draft.amount) || 0,
    p_method: draft.method,
    p_reference: draft.reference || null,
    p_invoice: draft.invoice || null,
    p_created_by: currentUser?.name ?? null,
  });
  if (error) return { error: error.message };
  pingActivity();
  return data;
}

export interface BookingRow {
  id: number;
  invoice: string | null;
  guest_name: string;
  status: string;
  expected_arrival: string;
  checkout_at: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  stays: {
    room_id: number;
    starts_at: string;
    ends_at: string;
    rooms: { number: string; locations: { name: string } | null } | null;
  }[];
  payments: { amount: number; method: string; voided: boolean; kind?: string }[] | null;
  charges: { amount: number; voided: boolean }[] | null;
}

export async function fetchAllBookingRows(): Promise<BookingRow[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, invoice, guest_name, status, expected_arrival, checkout_at, checked_in_at, checked_out_at, stays (room_id, starts_at, ends_at, rooms ( number )), payments (amount, method, voided, kind), charges (amount, voided)')
    .neq('status', 'cancelled');
  if (error) throw error;
  // Runtime embeds are objects (many-to-one); Supabase's typegen says arrays — cast
  return (data ?? []) as unknown as BookingRow[];
}

function kindFor(status: string): GridBar['kind'] {
  return status === 'checked_in' ? 'checkedIn'
    : status === 'booked' ? 'awaiting'
    : status === 'checked_out' ? 'inspect'
    : 'hold';
}

const lusakaTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' });

function labelFor(b: BookingRow): string {
  if (b.status === 'booked') return `${b.guest_name} · awaiting arrival`;
  if (b.status === 'checked_in') {
    return b.checked_in_at ? `${b.guest_name} · checked in ${lusakaTime(b.checked_in_at)}` : `${b.guest_name} · checked in`;
  }
  if (b.status === 'checked_out') {
    return b.checked_out_at ? `${b.guest_name} · checked out ${lusakaTime(b.checked_out_at)}` : `${b.guest_name} · checked out`;
  }
  return `${b.guest_name} · ${b.status.replace('_', ' ')}`;
}

function paymentOf(b: BookingRow): { amount?: number; method?: string; roomPaid?: number } {
  // Prefer the room payment; extras settlements don't represent the booking price
  const live = (b.payments ?? []).filter((x) => !x.voided);
  const roomPayments = live.filter((x) => x.kind === 'room' || x.kind === undefined);
  const p = roomPayments[0] ?? live[0];
  const roomPaid = roomPayments.reduce((s, x) => s + Number(x.amount), 0);
  return {
    ...(p ? { amount: Number(p.amount), method: p.method } : {}),
    ...(roomPayments.length ? { roomPaid } : {}),
  };
}

function extrasOf(b: BookingRow): { extrasTotal: number; extrasBalance: number } {
  const extrasTotal = (b.charges ?? [])
    .filter((charge) => !charge.voided)
    .reduce((sum, charge) => sum + Number(charge.amount), 0);
  const extrasPaid = (b.payments ?? [])
    .filter((payment) => !payment.voided && payment.kind === 'extra')
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  return { extrasTotal, extrasBalance: Math.max(0, extrasTotal - extrasPaid) };
}

// Overview window: bars positioned by day offset within the visible window.
// Rooms are indexed by database ID — room NAMES repeat across locations
// (Dam Lodge and Farm House both have "Room 1"), so name-based maps collide.
// Pure window math — synchronous, so any window can be computed instantly
// from already-fetched booking rows (no network round-trip per scroll).
export function computeWindowBars(
  rows: BookingRow[],
  windowStartISO: string,
  numDays: number,
  roomIndexById: Map<number, number>,
): GridBar[] {
  const windowStart = new Date(windowStartISO + 'T00:00:00').getTime();
  // Day indexes come from LUSAKA CALENDAR DATES: a bar spans [arrival date,
  // checkout date) — 1 night = exactly 1 column, and the checkout day's
  // column stays sellable (the guest is gone by 10:00).
  const dayIndex = (iso: string) => {
    const d = lusakaDate(iso);
    return Math.round((new Date(d + 'T00:00:00').getTime() - windowStart) / DAY_MS);
  };
  const bars: GridBar[] = [];

  for (const b of rows) {
    for (const stay of b.stays ?? []) {
      const idx = roomIndexById.get(stay.room_id);
      if (idx === undefined) continue;

      const start = Math.max(0, dayIndex(stay.starts_at));
      const end = Math.min(numDays, dayIndex(stay.ends_at));
      if (end <= start) continue;

      bars.push({
        room: idx + 1,
        start,
        end,
        kind: kindFor(b.status),
        label: labelFor(b),
        invoice: b.invoice ?? undefined,
        bookingId: b.id,
        ...paymentOf(b),
        ...extrasOf(b),
      });
    }
  }
  return bars;
}

export async function fetchWindowBars(
  windowStartISO: string,
  numDays: number,
  roomIndexById: Map<number, number>,
): Promise<GridBar[]> {
  const rows = await fetchAllBookingRows();
  return computeWindowBars(rows, windowStartISO, numDays, roomIndexById);
}

// Real booking records from the DB (empty until bookings exist).
// Includes every room charge as its own line-item row, plus walk-in payments.
export async function fetchRecords(): Promise<BookingRecord[]> {
  const [bookingsRes, walkinsRes, walkinCategories] = await Promise.all([
    supabase
      .from('bookings')
      .select('id, invoice, guest_name, guest_phone, status, expected_arrival, checkout_at, stays (room_id, rooms ( number, nightly_rate, locations ( name ) )), payments (amount, method, voided, kind), charges (description, amount, created_at, voided, category)')
      .neq('status', 'cancelled')
      .order('expected_arrival', { ascending: false }),
    supabase
      .from('payments')
      .select('id, invoice, amount, method, description, guest_name, recorded_at, voided, kind')
      .is('booking_id', null)
      .eq('voided', false),
    fetchWalkinCategories(),
  ]);
  if (bookingsRes.error) throw bookingsRes.error;
  if (walkinsRes.error) throw walkinsRes.error;

  const records: BookingRecord[] = [];
  for (const b of bookingsRes.data ?? []) {
    const row = b as unknown as {
      id: number; invoice: string | null; guest_name: string; guest_phone: string | null;
      status: string; expected_arrival: string; checkout_at: string;
      stays: { room_id: number; rooms: { number: string; nightly_rate: number | null; locations: { name: string } | null } | null }[] | null;
      payments: { amount: number; method: string; voided: boolean; kind?: string }[] | null;
      charges: { description: string; amount: number; created_at: string; voided: boolean; category?: string }[] | null;
    };
    const stays = row.stays ?? [];
    const stayStatus = row.status === 'checked_in' ? 'In house' : row.status === 'checked_out' ? 'Completed' : 'Booked';
    const firstStayRoom = firstOf(stays[0]?.rooms);
    const roomSummary = stays.length > 1
      ? stays.map((s) => firstOf(s.rooms)?.number ?? `#${s.room_id}`).join(', ')
      : (firstStayRoom?.number ?? '—');
    const locName = firstOf(firstStayRoom?.locations)?.name ?? '';
    const live = (row.payments ?? []).filter((x) => !x.voided);
    // One ledger row per booking — the payment appears once, with rooms
    // joined ("4, 7") like the folio rows below it. Every 'room' payment
    // counts, so split payments (cash + mobile) aren't dropped.
    const roomPayments = live.filter((x) => x.kind === 'room' || x.kind === undefined);
    const roomPaid = roomPayments.reduce((s, x) => s + Number(x.amount), 0);
    const method = [...new Set(roomPayments.map((x) => x.method))].join(' + ');
    const nights = Math.max(1, Math.round(
      (new Date(row.checkout_at).getTime() - new Date(row.expected_arrival).getTime()) / DAY_MS,
    ));
    // List price = every stayed room's nightly rate × nights; the gap to what
    // was charged is the discount given (same math as the booking form)
    const expectedTotal = stays.reduce(
      (s, st) => s + (Number(firstOf(st.rooms)?.nightly_rate) || 0) * nights,
      0,
    );
    const discount = expectedTotal > roomPaid ? expectedTotal - roomPaid : 0;
    if (stays.length > 0) {
      records.push({
        guest: row.guest_name,
        phone: row.guest_phone ?? '',
        room: roomSummary,
        location: locName,
        checkIn: `${new Date(row.expected_arrival).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })} ${lusakaTime(row.expected_arrival)}`,
        nights,
        amount: roomPaid,
        discount,
        method,
        invoice: row.invoice ?? '',
        status: stayStatus,
        kind: 'booking',
        bookingId: row.id,
      });
    }
    // Each bill attached to this booking gets its own line-item row — emitted
    // once per booking (not per room; multi-room bookings share one folio)
    for (const c of (row.charges ?? []).filter((x) => !x.voided)) {
      records.push({
        guest: row.guest_name,
        phone: '',
        room: roomSummary,
        location: locName,
        checkIn: `${new Date(c.created_at).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })} ${lusakaTime(c.created_at)}`,
        nights: 0,
        amount: Number(c.amount),
        method: 'On bill',
        invoice: row.invoice ?? '',
        status: stayStatus,
        kind: 'charge',
        bookingId: row.id,
        description: c.description,
        category: c.category,
      });
    }
  }

  // Walk-in payments — a client paid with no booking (activities, events)
  for (const p of walkinsRes.data ?? []) {
    records.push({
      guest: p.guest_name ?? 'Walk-in',
      phone: '',
      room: '—',
      location: '—',
      checkIn: `${new Date(p.recorded_at).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })} ${lusakaTime(p.recorded_at)}`,
      nights: 0,
      amount: Number(p.amount),
      method: p.method,
      invoice: p.invoice ?? '',
      status: 'Paid',
      kind: 'payment',
      description: p.description ?? undefined,
      category: walkinCategories.get(p.id),
    });
  }
  return records;
}

// Real event log from the activity_log table, filtered to the selected Lusaka date.
// scope 'reception': desk operations only (bookings, check-ins/outs, room states, payments)
// scope 'management': everything, including staff management actions
export async function fetchLogs(dateStr: string, scope: 'reception' | 'management' = 'reception'): Promise<LogEvent[]> {
  const { data, error } = await supabase
    .from('activity_log')
    .select('id, action, at, users ( name )')
    .order('at', { ascending: false });
  if (error) throw error;

  return (data ?? [])
    .filter((l) => new Date(l.at).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' }) === dateStr)
    .filter((l) => scope === 'management' || !l.action.startsWith('staff '))
    .map((l) => {
      const row = l as { id: number; action: string; at: string; users?: { name?: string } | null };
      const m = row.action.match(/ — by (.+)$/);
      const action = row.action.toLowerCase();
      const tone: LogEvent['tone'] =
        action.startsWith('checkin') ? 'in'
        : action.startsWith('checkout') ? 'out'
        : action.includes('payment') || action.includes('charge') || action.includes('paid') ? 'money'
        : 'info';
      return {
        time: new Date(row.at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' }),
        text: row.action,
        tone,
        who: firstOf(row.users)?.name ?? m?.[1] ?? undefined,
      };
    })
    .reverse(); // chronological order
}

export async function bookingAction(verb: string, bookingId: number, label: string): Promise<string | null> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {};
  if (verb === 'checkin') {
    patch.status = 'checked_in';
    patch.checked_in_at = now;
  } else if (verb === 'checkout') {
    patch.status = 'checked_out';
    patch.checked_out_at = now;
  } else if (verb === 'mark-ready') {
    patch.status = 'booked';
  } else if (verb === 'release') {
    patch.status = 'cancelled';
  }
  const { error } = await supabase.from('bookings').update(patch).eq('id', bookingId);
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `${verb}: ${label}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    booking_id: bookingId,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

// Room state actions: processing / maintenance / unavailable / back to ready
export async function setRoomState(roomId: number, housekeeping: string, roomLabel: string): Promise<string | null> {
  const { error } = await supabase.from('rooms').update({ housekeeping }).eq('id', roomId);
  if (error) return error.message;
  if (housekeeping === 'ready') {
    await supabase.from('holds').update({ released: true }).eq('room_id', roomId).eq('released', false);
  }
  await supabase.from('activity_log').insert({
    action: `room ${housekeeping}: ${roomLabel}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

// Hold room(s) for 3 hours: room state 'hold' + a holds row with expiry + log.
// A hold is NOT a booking — the room reads "held" everywhere.
export async function holdRooms(roomIds: number[], note: string, roomLabel: string): Promise<string | null> {
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 3 * 3_600_000).toISOString();
  for (const id of roomIds) {
    const err = await setRoomState(id, 'hold', roomLabel);
    if (err) return err;
    const { error } = await supabase.from('holds').insert({
      room_id: id,
      starts_at: now,
      ends_at: expires,
      expires_at: expires,
      note: note || null,
      set_by: currentUser?.id,
      released: false,
    });
    if (error) return error.message;
  }
  pingActivity();
  return null;
}

// Time-boxed room block (maintenance / unavailable / hold): state flag + a
// holds row carrying the window, so availability checks can scope it by date.
// Refuses when a live booking overlaps the window — a room can't be both
// booked and out of service for the same dates; move the guest first.
export async function blockRooms(
  roomIds: number[], state: string, startsAt: string, endsAt: string, roomLabel: string,
): Promise<string | null> {
  for (const id of roomIds) {
    const { data: conflicts, error: cErr } = await supabase
      .from('stays')
      .select('starts_at, ends_at, bookings!inner (status, guest_name, invoice)')
      .eq('room_id', id)
      .lt('starts_at', endsAt)
      .gt('ends_at', startsAt)
      .neq('bookings.status', 'cancelled');
    if (cErr) return cErr.message;
    const conflict = (conflicts ?? [])[0] as
      | { starts_at: string; ends_at: string; bookings?: { guest_name?: string; invoice?: string } | { guest_name?: string; invoice?: string }[] | null }
      | undefined;
    if (conflict) {
      const bk = firstOf(conflict.bookings);
      return `${roomLabel} has a booking in that window (${bk?.guest_name ?? 'guest'}${bk?.invoice ? ` · ${bk.invoice}` : ''}). Move or cancel the booking first.`;
    }
    await supabase.from('holds').update({ released: true }).eq('room_id', id).eq('released', false);
    const err = await setRoomState(id, state, roomLabel);
    if (err) return err;
    const { error } = await supabase.from('holds').insert({
      room_id: id,
      starts_at: startsAt,
      ends_at: endsAt,
      expires_at: endsAt,
      note: `block:${state}`,
      set_by: currentUser?.id,
      released: false,
    });
    if (error) return error.message;
  }
  pingActivity();
  return null;
}

// Extras balance for a booking: room charges minus extras settlements
function extrasBalance(b: {
  payments?: { amount: number; voided: boolean; kind?: string }[] | null;
  charges?: { amount: number; voided: boolean }[] | null;
}): number {
  const charged = (b.charges ?? []).filter((c) => !c.voided).reduce((s, c) => s + Number(c.amount), 0);
  const settled = (b.payments ?? []).filter((p) => !p.voided && p.kind === 'extra').reduce((s, p) => s + Number(p.amount), 0);
  return Math.max(0, charged - settled);
}

// Live alerts derived from real data:
//  - overdue checkout: checked-in booking past its checkout time
//  - awaiting check-in: booked guest whose arrival time has passed
//  - needs inspection / awaiting cleaning: room housekeeping state
export async function fetchAlerts(): Promise<AlertItem[]> {
  const now = new Date().toISOString();
  const alerts: AlertItem[] = [];
  const todayStr = lusakaDate(now);
  // "Today" when it's today, otherwise just the date — never a time
  const dayLabel = (iso: string) =>
    lusakaDate(iso) === todayStr
      ? 'Today'
      : new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Lusaka', day: 'numeric', month: 'short' });

  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('id, invoice, guest_name, status, expected_arrival, checkout_at, stays (room_id, rooms ( number, locations ( name ) )), payments (amount, voided, kind), charges (amount, voided)')
    .in('status', ['checked_in', 'booked']);
  if (error) throw error;

  for (const b of bookings ?? []) {
    for (const stay of b.stays ?? []) {
      const room = firstOf(stay.rooms);
      const roomNumber = room?.number ?? `#${stay.room_id}`;
      const locName = firstOf(room?.locations)?.name;
      // Alert text: guest name · room number · expected/checkout date.
      // Location shows in the card's corner — no invoice in alerts.
      if (b.status === 'checked_in' && b.checkout_at < now) {
        alerts.push({
          id: 10000 + b.id,
          tag: 'Overdue checkout',
          tone: 'bad',
          text: `${b.guest_name} · ${roomNumber} · checkout was ${dayLabel(b.checkout_at)}`,
          action: 'Check out',
          location: locName,
          status: 'in house',
          kind: 'checkout',
          bookingId: b.id,
        });
      } else if (b.status === 'booked' && b.expected_arrival <= now) {
        alerts.push({
          id: 20000 + b.id,
          tag: 'Awaiting check-in',
          tone: 'warn',
          text: `${b.guest_name} · ${roomNumber} · awaiting arrival`,
          action: 'Check in',
          location: locName,
          status: 'booked',
          kind: 'checkin',
          bookingId: b.id,
        });
      }
    }

    // In-house guests with unpaid extras — "they added a meal, balance is K___"
    if (b.status === 'checked_in') {
      const stay = b.stays?.[0];
      const roomNums = (b.stays ?? [])
        .map((s) => firstOf(s.rooms)?.number ?? `#${s.room_id}`)
        .join(', ');
      const extrasOwed = extrasBalance(b);
      if (stay && extrasOwed > 0) {
        alerts.push({
          id: 40000 + b.id,
          tag: 'Room balance',
          tone: 'bad',
          text: `${b.guest_name} · ${roomNums} · owes K${extrasOwed.toLocaleString()} in extras`,
          action: 'View booking',
          location: firstOf(firstOf(stay?.rooms)?.locations)?.name,
          status: 'in house',
          roomId: stay.room_id,
          bookingId: b.id,
          kind: 'balance',
        });
      }
    }
  }

  // Rooms on hold — awaiting payment, follow up
  const { data: heldRooms } = await supabase
    .from('rooms')
    .select('id, number, locations ( name )')
    .eq('housekeeping', 'hold');
  for (const r of heldRooms ?? []) {
    alerts.push({
      id: 30000 + r.id,
      tag: 'Room on hold',
      tone: 'warn',
      text: `${r.number} · awaiting payment`,
      action: 'Mark Available',
      location: (r.locations as unknown as { name: string } | null)?.name ?? undefined,
      status: 'held',
      kind: 'hold',
      roomId: r.id,
    });
  }

  return alerts;
}

// ---------------------------------------------------------------------------
// GM dashboard — everything computed from real tables, Lusaka time
// ---------------------------------------------------------------------------

const lusakaDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });

export interface ActivityEntry { id: number; text: string; date: string; time: string; who?: string }
export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: 'staff' | 'reception' | 'gm' | 'restaurant';
  status: string;
  department: string;
}
export interface GmData {
  kpis: Kpi[];
  revenue: RevenuePoint[];
  revenueMonths: RevenuePoint[];
}

// Activity entries for a Lusaka date range (inclusive), chronological.
// scope 'reception': desk activities only — staff-account actions live in management Logs.
export async function fetchActivityRange(
  fromStr: string,
  toStr: string,
  scope: 'reception' | 'management' = 'reception',
): Promise<ActivityEntry[]> {
  const { data, error } = await supabase
    .from('activity_log')
    .select('id, action, at, users ( name )')
    .order('at', { ascending: false });
  if (error) throw error;

  return (data ?? [])
    .filter((l) => {
      const d = lusakaDate(l.at);
      return d >= fromStr && d <= toStr;
    })
    .filter((l) => scope === 'management' || !l.action.startsWith('staff '))
    .map((l) => {
      const row = l as { id: number; action: string; at: string; users?: { name?: string } | null };
      const m = row.action.match(/ — by (.+)$/);
      return {
        id: row.id,
        text: row.action,
        date: lusakaDate(row.at),
        time: new Date(row.at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' }),
        who: firstOf(row.users)?.name ?? m?.[1] ?? undefined,
      };
    })
    .reverse();
}

// Everything the booking form needs to compute per-date vacancies client-side
export interface VacancyRoom { id: number; number: string; state: string; locationName: string }
export type BlockState = 'hold' | 'maintenance' | 'unavailable';
export interface VacancyBlock { room_id: number; starts_at: string; ends_at: string; state: BlockState }
export interface VacancyData {
  rooms: VacancyRoom[];
  stays: { room_id: number; starts_at: string; ends_at: string }[];
  blocks: VacancyBlock[];
}

// Release room blocks whose window has passed: mark the holds rows released
// and return each room to 'ready' — but only when it has no other live block
// and is still flagged as a blocked state (a booking's stays don't touch
// housekeeping, so 'ready'/in-house flags stay as they are).
export async function releaseExpiredBlocks(): Promise<void> {
  const now = new Date().toISOString();
  const { data: expired, error } = await supabase
    .from('holds')
    .select('id, room_id')
    .eq('released', false)
    .lte('ends_at', now);
  if (error || !expired?.length) return;
  const roomIds = [...new Set(expired.map((h) => h.room_id))];
  await supabase.from('holds').update({ released: true }).in('id', expired.map((h) => h.id));
  const { data: remaining } = await supabase
    .from('holds')
    .select('room_id')
    .in('room_id', roomIds)
    .eq('released', false)
    .gt('ends_at', now);
  const stillBlocked = new Set((remaining ?? []).map((r) => r.room_id));
  const toFree = roomIds.filter((id) => !stillBlocked.has(id));
  if (toFree.length) {
    await supabase
      .from('rooms')
      .update({ housekeeping: 'ready' })
      .in('id', toFree)
      .in('housekeeping', ['hold', 'maintenance', 'unavailable']);
  }
}

// Does a live block overlap [start, end)? Same half-open convention as stays.
export function roomBlockState(
  blocks: VacancyBlock[], roomId: number, start: Date, end: Date,
): BlockState | null {
  const hit = blocks.find(
    (b) => b.room_id === roomId && new Date(b.starts_at) < end && new Date(b.ends_at) > start,
  );
  return hit?.state ?? null;
}

export async function fetchVacancyData(): Promise<VacancyData> {
  await releaseExpiredBlocks().catch(() => {});
  const [roomsRes, bookingsRes, holdsRes] = await Promise.all([
    supabase.from('rooms').select('id, number, housekeeping, locations ( name )'),
    supabase
      .from('bookings')
      .select('stays (room_id, starts_at, ends_at)')
      .neq('status', 'cancelled'),
    supabase
      .from('holds')
      .select('room_id, starts_at, ends_at, note')
      .eq('released', false),
  ]);
  if (roomsRes.error) throw roomsRes.error;
  if (bookingsRes.error) throw bookingsRes.error;
  if (holdsRes.error) throw holdsRes.error;

  const rooms: VacancyRoom[] = (roomsRes.data ?? []).map((r) => {
    const row = r as { id: number; number: string; housekeeping: string; locations?: { name?: string } | { name?: string }[] | null };
    return {
      id: row.id,
      number: row.number,
      state: row.housekeeping,
      locationName: firstOf(row.locations)?.name ?? '',
    };
  });
  const stays = (bookingsRes.data ?? []).flatMap((b) => {
    const row = b as { stays?: { room_id: number; starts_at: string; ends_at: string }[] | null };
    return row.stays ?? [];
  });
  const blocks: VacancyBlock[] = (holdsRes.data ?? []).map((h) => {
    const row = h as { room_id: number; starts_at: string; ends_at: string; note: string | null };
    const note = row.note ?? '';
    const state: BlockState = note.startsWith('block:')
      ? (note.slice(6) as BlockState)
      : 'hold';
    return { room_id: row.room_id, starts_at: row.starts_at, ends_at: row.ends_at, state };
  });
  return { rooms, stays, blocks };
}

// Employee list for the GM's Staff tab (needs the "authenticated read users" policy)
export async function fetchStaffList(): Promise<StaffMember[]> {
  const { data, error } = await supabase
    .from('users')
    .select('id, name, email, role, status, department')
    .order('department')
    .order('name');
  if (error) throw error;
  return (data ?? []) as StaffMember[];
}

// Add a staff member: creates the login + profile (GM only, via create_staff)
export async function addStaff(input: {
  name: string;
  email: string;
  password: string;
  role: string;
  department: string;
}): Promise<string | null> {
  const { data, error } = await supabase.rpc('create_staff', {
    p_name: input.name,
    p_email: input.email,
    p_password: input.password,
    p_role: input.role,
    p_department: input.department,
  });
  if (error) return error.message;
  const res = data as { error?: string } | null;
  if (res?.error) return res.error;

  // Welcome email via the send-staff-welcome edge function (no-op if not deployed yet)
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url && anonKey) {
    fetch(`${url}/functions/v1/send-staff-welcome`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ name: input.name, email: input.email }),
    }).catch(() => {});
  }
  return null;
}

// Suspend / reinstate a staff member (GM only, via set_staff_status)
export async function setStaffStatus(id: string, status: 'approved' | 'disabled'): Promise<string | null> {
  const { data, error } = await supabase.rpc('set_staff_status', { p_id: id, p_status: status });
  if (error) return error.message;
  const res = data as { error?: string } | null;
  return res?.error ?? null;
}

// Reset a staff member's password back to the default (GM only, via reset_staff_password)
export async function resetStaffPassword(id: string, password: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('reset_staff_password', { p_id: id, p_password: password });
  if (error) return error.message;
  const res = data as { error?: string } | null;
  return res?.error ?? null;
}

// Permanently delete a staff member: login + profile (GM only, via delete_staff)
export async function deleteStaff(id: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('delete_staff', { p_id: id });
  if (error) return error.message;
  const res = data as { error?: string } | null;
  return res?.error ?? null;
}

export async function fetchGmData(): Promise<GmData> {
  const [roomsRes, bookingsRes, paymentsRes, chargesRes] = await Promise.all([
    supabase.from('rooms').select('id, housekeeping, locations ( name )'),
    supabase
      .from('bookings')
      .select('id, status, expected_arrival, checkout_at, stays (room_id, starts_at, ends_at)')
      .neq('status', 'cancelled'),
    supabase.from('payments').select('amount, recorded_at, voided, kind'),
    supabase.from('charges').select('amount, created_at, voided'),
  ]);
  if (roomsRes.error) throw roomsRes.error;
  if (bookingsRes.error) throw bookingsRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (chargesRes.error) throw chargesRes.error;

  const rooms = (roomsRes.data ?? []) as { id: number; housekeeping: string; locations?: { name?: string } | { name?: string }[] | null }[];
  const bookings = bookingsRes.data ?? [];
  const payments = (paymentsRes.data ?? []) as { amount: number; recorded_at: string; voided: boolean; kind?: string }[];
  const charges = (chargesRes.data ?? []) as { amount: number; created_at: string; voided: boolean }[];

  const today = lusakaDate(new Date().toISOString());
  const now = new Date();
  // Revenue = room + walk-in payments (money taken) + room charges (money billed).
  // 'extra' payments settle charges already counted — excluded to avoid double counting.
  const revenueEntries: { at: string; amount: number }[] = [
    ...payments.filter((p) => !p.voided && p.kind !== 'extra').map((p) => ({ at: p.recorded_at, amount: Number(p.amount) })),
    ...charges.filter((c) => !c.voided).map((c) => ({ at: c.created_at, amount: Number(c.amount) })),
  ];

  // --- KPIs: the four operating questions ---
  // Rooms per location (by database ID — names repeat across locations)
  const roomLoc = new Map<number, string>();
  const locTotals = new Map<string, number>();
  for (const r of rooms) {
    const loc = firstOf(r.locations)?.name ?? 'Rooms';
    roomLoc.set(r.id, loc);
    locTotals.set(loc, (locTotals.get(loc) ?? 0) + 1);
  }

  // 1. Tonight: rooms whose stay covers the night of today
  const soldRoomIds = new Set<number>();
  for (const b of bookings) {
    for (const st of (b as { stays?: { room_id: number; starts_at: string; ends_at: string }[] | null }).stays ?? []) {
      if (lusakaDate(st.starts_at) <= today && today < lusakaDate(st.ends_at)) soldRoomIds.add(st.room_id);
    }
  }
  const soldPerLoc = new Map<string, number>();
  for (const id of soldRoomIds) {
    const loc = roomLoc.get(id);
    if (loc) soldPerLoc.set(loc, (soldPerLoc.get(loc) ?? 0) + 1);
  }

  // 2. Today's money (payments taken + bills charged to rooms)
  const todayPayments = revenueEntries.filter((p) => lusakaDate(p.at) === today);
  const revToday = todayPayments.reduce((s, p) => s + p.amount, 0);

  // 3. Due out tomorrow: rooms freeing up in the morning (the selling picture for tomorrow)
  const tomorrow = lusakaDate(new Date(now.getTime() + DAY_MS).toISOString());
  const dueOutTomorrow = bookings.filter(
    (b) => (b as { status: string }).status === 'checked_in' && lusakaDate((b as { checkout_at: string }).checkout_at) === tomorrow,
  ).length;

  // 4. Arrivals today: expected today (arrived or still awaited)
  const arrivalsToday = bookings.filter((b) => {
    const row = b as { status: string; expected_arrival: string };
    return lusakaDate(row.expected_arrival) === today && (row.status === 'booked' || row.status === 'checked_in');
  });
  const awaitedToday = arrivalsToday.filter((b) => (b as { status: string }).status === 'booked').length;

  const kpis: Kpi[] = [
    { label: 'Tonight', value: `${soldRoomIds.size} / ${rooms.length}`, note: 'rooms sold for tonight',
      columns: [...locTotals.entries()].map(([loc, n]) => ({ label: loc, value: `${soldPerLoc.get(loc) ?? 0}/${n}` })) },
    { label: "Today's money", value: `K${revToday.toLocaleString()}`, note: `${todayPayments.length} payments recorded` },
    { label: 'Guest flow', value: '', note: `${awaitedToday} still awaited today`,
      columns: [
        { label: 'Arrivals today', value: String(arrivalsToday.length), sub: `${awaitedToday} still awaited` },
        { label: 'Due out tomorrow', value: String(dueOutTomorrow), sub: 'rooms freeing up' },
      ] },
  ];

  // --- Revenue, last 7 days (payments + charges by recorded date, zero-filled) ---
  const revenue: RevenuePoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY_MS);
    const day = lusakaDate(d.toISOString());
    const amount = revenueEntries.filter((p) => lusakaDate(p.at) === day).reduce((s, p) => s + p.amount, 0);
    revenue.push({ day: day.slice(5), amount, today: i === 0 });
  }

  // --- Revenue, last 7 months (payments + charges by recorded month, zero-filled) ---
  const revenueMonths: RevenuePoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const amount = revenueEntries.filter((p) => lusakaDate(p.at).slice(0, 7) === prefix).reduce((s, p) => s + p.amount, 0);
    const label = d.getFullYear() === now.getFullYear()
      ? d.toLocaleDateString('en-GB', { month: 'short' })
      : `${d.toLocaleDateString('en-GB', { month: 'short' })} '${String(d.getFullYear()).slice(2)}`;
    revenueMonths.push({ day: label, amount, today: i === 0 });
  }

  return { kpis, revenue, revenueMonths };
}

// --- Day report — the end-of-day summary for any chosen date (Lusaka time) ---
export interface DayReportLine { name: string; amount: number; count: number; qty: number }
export interface DayReportArea { total: number; count: number; lines: DayReportLine[] }

export interface DayReport {
  date: string;
  roomsTotal: number;
  roomsSold: number;
  soldByLoc: { loc: string; sold: number; total: number }[];
  arrivalsExpected: number;
  arrivalsCheckedIn: number;
  // Expected arrivals with no check-in recorded yet (no-show on past dates)
  arrivalsPending: number;
  departuresDue: number;
  departuresDone: number;
  // Due departures still in house, and ones checked out after their due date
  departuresPending: number;
  departuresLate: number;
  // Money by area — reception side (accommodation + activities + events =
  // receptionTotal); the bar & restaurant till stays separate
  accommodation: DayReportArea;
  activities: DayReportArea;
  events: DayReportArea;
  receptionTotal: number;
  barRestaurant: DayReportArea;
  byMethod: { method: string; sum: number; count: number }[];
}

const emptyArea = (): DayReportArea => ({ total: 0, count: 0, lines: [] });
const addToArea = (area: DayReportArea, name: string, amount: number, qty = 1) => {
  area.total += amount;
  const line = area.lines.find((l) => l.name === name);
  if (line) { line.amount += amount; line.count += 1; line.qty += qty; }
  else area.lines.push({ name, amount, count: 1, qty });
};

interface MoneyPaymentRow {
  id?: number;
  amount: number; method: string | null; recorded_at: string; voided: boolean;
  kind?: string; invoice?: string | null; description?: string | null;
  booking_id?: number | null;
}
interface MoneyChargeRow {
  amount: number; category?: string; description?: string; created_at: string; voided: boolean;
  items?: { name: string; qty: number; price: number }[] | null;
}
interface MoneyOrderRow {
  amount: number; created_at: string;
  items?: { name: string; qty: number; price: number }[] | null;
}

// Catalogue unit prices — used to break a comma-joined bill description
// ("2× Swimming — Adult, 1× Lunch") back into per-item rows. Walk-in
// payments store only that description, so this is how their lines are
// recovered. Keys cover every description format in use:
//   services/menu name      — "Swimming — Adult", "Chips"
//   "Bar · name"            — menu line on a reception bill
//   "name (bar)"            — menu line on a reception POS sale
export type PriceList = Map<string, number>;

function parseBillLines(
  desc: string,
  prices: PriceList,
): { name: string; qty: number; amount: number }[] | null {
  const body = desc.split(' · Notes:')[0].trim();
  if (!body) return null;
  const lines: { name: string; qty: number; amount: number }[] = [];
  for (const part of body.split(', ')) {
    const m = part.trim().match(/^(?:(\d+)×\s+)?(.+?)(?:\s+−K([\d,]+(?:\.\d+)?))?$/);
    if (!m) return null;
    const qty = m[1] ? Number(m[1]) : 1;
    const name = m[2].trim();
    if (m[3] !== undefined) {
      // Discount lines carry their own amount ("Discount given −K300")
      lines.push({ name, qty, amount: -Number(m[3].replace(/,/g, '')) });
    } else {
      const unit = prices.get(name);
      if (unit === undefined) return null; // can't price it — keep the bill whole
      lines.push({ name, qty, amount: qty * unit });
    }
  }
  return lines.length > 0 ? lines : null;
}

// One bill (walk-in payment or item-less charge) → one row per item.
// Any gap between priced items and the bill total (price edits, custom
// amounts) lands on an "Other" row so the area total stays exact.
function addBillToArea(
  area: DayReportArea,
  description: string | null | undefined,
  fallback: string,
  amount: number,
  prices: PriceList,
) {
  const parsed = description ? parseBillLines(description, prices) : null;
  if (!parsed) {
    addToArea(area, description?.split(' · Notes:')[0].trim() || fallback, amount);
    return;
  }
  let used = 0;
  for (const l of parsed) {
    addToArea(area, l.name, l.amount, l.qty);
    used += l.amount;
  }
  const rest = amount - used;
  if (rest !== 0) addToArea(area, 'Other', rest);
}

export interface AreaReport {
  accommodation: DayReportArea;
  activities: DayReportArea;
  events: DayReportArea;
  receptionTotal: number;
  barRestaurant: DayReportArea;
  byMethod: { method: string; sum: number; count: number }[];
  // Cash actually received for the front desk — room + walk-in payments in
  // the reception areas only ('extra' settlements and the F&B till excluded)
  receptionCollected: number;
  receptionPayments: number;
  receptionByMethod: { method: string; sum: number; count: number }[];
}

// "Swimming — Adult" + "Swimming — Child" report as one "Swimming" row —
// the adult/child price tiers are the same activity.
const ADULT_CHILD_SUFFIX = /\s*(?:[—–-]\s*|\()(?:adult|child|kid)s?\s*\)?\s*$/i;
function mergeActivityLines(lines: DayReportLine[]) {
  const byName = new Map<string, DayReportLine>();
  const order: string[] = [];
  for (const l of lines) {
    const key = l.name.replace(ADULT_CHILD_SUFFIX, '').trim() || l.name;
    const existing = byName.get(key);
    if (existing) {
      existing.amount += l.amount;
      existing.count += l.count;
      existing.qty += l.qty;
    } else {
      byName.set(key, { ...l, name: key });
      order.push(key);
    }
  }
  lines.length = 0;
  for (const k of order) lines.push(byName.get(k)!);
}

// payments.category only exists after the sale-category migration — fetch it
// in a side query so reports keep working (invoice-prefix fallback) until then
async function fetchWalkinCategories(): Promise<Map<number, string>> {
  const { data, error } = await supabase
    .from('payments')
    .select('id, category')
    .eq('kind', 'walk-in');
  if (error) return new Map();
  return new Map(
    (data ?? [])
      .filter((r) => r.category)
      .map((r) => [r.id as number, r.category as string]),
  );
}

// Split payments/charges/orders into the report areas:
// accommodation + activities + events = reception total; F&B stays separate.
// Every sold item gets its own line — charges/orders carry an items list,
// walk-in payments are broken up via the catalogue price list.
// stayWeights (booking_id → location → room count) attributes room payments
// to the lodge holding most of the booking's rooms.
// walkinCategories (payment id → desk) comes from payments.category; rows
// recorded before the migration fall back to the invoice prefix.
function splitMoneyByArea(
  dayPayments: MoneyPaymentRow[],
  dayCharges: MoneyChargeRow[],
  dayOrders: MoneyOrderRow[],
  prices: PriceList,
  stayWeights: Map<number, Map<string, number>>,
  walkinCategories: Map<number, string>,
): AreaReport {
  const accommodation = emptyArea();
  const activities = emptyArea();
  const events = emptyArea();
  const barRestaurant = emptyArea();
  const byMethodMap = new Map<string, { sum: number; count: number }>();
  const receptionByMethodMap = new Map<string, { sum: number; count: number }>();
  let receptionCollected = 0;
  let receptionPayments = 0;

  for (const p of dayPayments) {
    const amount = Number(p.amount);
    const m = p.method ?? 'Other';
    const cur = byMethodMap.get(m) ?? { sum: 0, count: 0 };
    cur.sum += amount;
    cur.count += 1;
    byMethodMap.set(m, cur);

    // Room payments and reception walk-ins count as front-desk collections;
    // F&B walk-ins and 'extra' folio settlements do not
    let receptionSide = false;
    if (p.kind === 'walk-in') {
      // payments.category names the desk; the invoice prefix
      // (ACT- / EVT- / RST- / BAR- / POS-) covers pre-migration rows
      const cat = p.id != null ? walkinCategories.get(p.id) : undefined;
      const prefix = (p.invoice ?? '').slice(0, 3);
      const target = cat === 'activity' || (!cat && prefix === 'ACT') ? activities
        : cat === 'event' || (!cat && prefix === 'EVT') ? events
        : barRestaurant; // restaurant / bar / sale = food & drink till
      receptionSide = target !== barRestaurant;
      target.count += 1;
      addBillToArea(target, p.description, 'Walk-in sale', amount, prices);
    } else if (p.kind === 'room' || p.kind === undefined) {
      // 'extra' payments settle charges already counted — excluded.
      // Room money lands under the lodge holding most of the booking's rooms.
      const weights = p.booking_id != null ? stayWeights.get(p.booking_id) : undefined;
      let loc = 'Other';
      if (weights && weights.size > 0) {
        let best = -1;
        for (const [name, w] of weights) {
          if (w > best) { best = w; loc = name; }
        }
      }
      accommodation.count += 1;
      addToArea(accommodation, loc, amount);
      receptionSide = true;
    }

    if (receptionSide) {
      receptionCollected += amount;
      receptionPayments += 1;
      const rm = receptionByMethodMap.get(m) ?? { sum: 0, count: 0 };
      rm.sum += amount;
      rm.count += 1;
      receptionByMethodMap.set(m, rm);
    }
  }

  // Room charges billed in the range — one clean row per billed item
  // ("Boat cruise — K150"); falls back to the description when the
  // charge has no item list. Notes are dropped from the label.
  for (const c of dayCharges) {
    const target = c.category === 'activity' ? activities
      : c.category === 'event' ? events
      : barRestaurant; // restaurant / bar / custom
    target.count += 1;
    if (c.items && c.items.length > 0) {
      for (const it of c.items) {
        addToArea(target, it.name || 'Item', Number(it.qty) * Number(it.price), Number(it.qty));
      }
    } else {
      addBillToArea(target, c.description, 'Room charge', Number(c.amount), prices);
    }
  }

  // Kitchen & counter food/drink orders live in the bar & restaurant till
  for (const o of dayOrders) {
    barRestaurant.count += 1;
    if (o.items && o.items.length > 0) {
      for (const it of o.items) {
        addToArea(barRestaurant, it.name || 'Item', Number(it.qty) * Number(it.price), Number(it.qty));
      }
    } else {
      addToArea(barRestaurant, 'Kitchen orders', Number(o.amount));
    }
  }

  mergeActivityLines(activities.lines);

  // Biggest earners first in every area box
  for (const a of [accommodation, activities, events, barRestaurant]) {
    a.lines.sort((x, y) => y.amount - x.amount);
  }

  return {
    accommodation,
    activities,
    events,
    receptionTotal: accommodation.total + activities.total + events.total,
    barRestaurant,
    byMethod: [...byMethodMap.entries()].map(([method, v]) => ({ method, ...v })),
    receptionCollected,
    receptionPayments,
    receptionByMethod: [...receptionByMethodMap.entries()].map(([method, v]) => ({ method, ...v })),
  };
}

// Catalogue prices for splitting joined bill descriptions into item rows.
// Tolerates failure — without it the report still works, just less itemized.
async function fetchPriceList(): Promise<PriceList> {
  const [svc, menu] = await Promise.all([
    supabase.from('services').select('name, price'),
    supabase.from('menu_items').select('name, section, price'),
  ]);
  const prices: PriceList = new Map();
  for (const s of (svc.data ?? []) as { name: string; price: number }[]) {
    prices.set(s.name, Number(s.price));
  }
  for (const mi of (menu.data ?? []) as { name: string; section: string; price: number }[]) {
    const price = Number(mi.price);
    prices.set(mi.name, price);
    prices.set(`${mi.section === 'bar' ? 'Bar' : 'Restaurant'} · ${mi.name}`, price);
    prices.set(`${mi.name} (${mi.section})`, price);
  }
  return prices;
}

// booking_id → lodge name → number of the booking's rooms there.
// Room payments are attributed to the lodge holding most of those rooms.
async function fetchStayLocationWeights(
  bookingIds: number[],
): Promise<Map<number, Map<string, number>>> {
  const result = new Map<number, Map<string, number>>();
  const ids = [...new Set(bookingIds)];
  if (ids.length === 0) return result;
  const { data, error } = await supabase
    .from('stays')
    .select('booking_id, rooms ( locations ( name ) )')
    .in('booking_id', ids);
  if (error) return result; // tolerate — payments fall back to 'Other'
  for (const row of data ?? []) {
    const r = row as {
      booking_id: number;
      rooms?: { locations?: { name?: string } | { name?: string }[] | null } | null;
    };
    const loc = firstOf(firstOf(r.rooms)?.locations)?.name ?? 'Other';
    const m = result.get(r.booking_id) ?? new Map<string, number>();
    m.set(loc, (m.get(loc) ?? 0) + 1);
    result.set(r.booking_id, m);
  }
  return result;
}

// Money by area over any date range — powers the Finance tab's area cards
export async function fetchAreaReport(fromISO: string, toISO: string): Promise<AreaReport> {
  const [paymentsRes, chargesRes, ordersRes, prices, walkinCategories] = await Promise.all([
    supabase.from('payments').select('id, amount, method, recorded_at, voided, kind, invoice, description, booking_id'),
    supabase.from('charges').select('amount, category, description, items, created_at, voided'),
    supabase.from('restaurant_orders').select('amount, created_at, items'),
    fetchPriceList(),
    fetchWalkinCategories(),
  ]);
  if (paymentsRes.error) throw paymentsRes.error;
  if (chargesRes.error) throw chargesRes.error;
  if (ordersRes.error) throw ordersRes.error;

  const inRange = (iso: string) => {
    const d = lusakaDate(iso);
    return d >= fromISO && d <= toISO;
  };
  const payments = (paymentsRes.data ?? []) as MoneyPaymentRow[];
  const charges = (chargesRes.data ?? []) as MoneyChargeRow[];
  const orders = (ordersRes.data ?? []) as MoneyOrderRow[];
  const stayWeights = await fetchStayLocationWeights(
    payments.filter((p) => !p.voided && inRange(p.recorded_at)).map((p) => p.booking_id ?? -1),
  );

  return splitMoneyByArea(
    payments.filter((p) => !p.voided && inRange(p.recorded_at)),
    charges.filter((c) => !c.voided && inRange(c.created_at)),
    orders.filter((o) => inRange(o.created_at)),
    prices,
    stayWeights,
    walkinCategories,
  );
}

// --- Event bill details: the raw rows behind the Events & Conf. lines -------
// Finance lines keep only the description "head" (notes stripped, and bills
// with hand-priced items like "Buffet (per person)" stay whole). This refetches
// the source payments/charges so the details card can show the attached items,
// notes, guest, and payment method. `head` matches the finance line name.
export interface EventBillDetail {
  head: string;
  notes?: string;
  guestName?: string;
  invoice?: string;
  method?: string;
  amount: number;
  items?: { name: string; qty: number; price: number }[];
}

export async function fetchEventBillDetails(fromISO: string, toISO: string): Promise<EventBillDetail[]> {
  // payments.category names the desk on new rows; the EVT- prefix covers
  // pre-migration rows and databases where the column doesn't exist yet
  const paymentsQuery = async () => {
    const withCategory = await supabase.from('payments')
      .select('invoice, guest_name, description, method, amount, recorded_at, category')
      .eq('kind', 'walk-in')
      .eq('voided', false)
      .or('category.eq.event,invoice.like.EVT-%');
    if (!withCategory.error) return withCategory;
    return supabase.from('payments')
      .select('invoice, guest_name, description, method, amount, recorded_at')
      .eq('kind', 'walk-in')
      .like('invoice', 'EVT-%')
      .eq('voided', false);
  };
  const [paymentsRes, chargesRes] = await Promise.all([
    paymentsQuery(),
    supabase.from('charges')
      .select('description, items, amount, created_at, bookings ( guest_name )')
      .eq('category', 'event')
      .eq('voided', false),
  ]);
  if (paymentsRes.error) throw paymentsRes.error;
  if (chargesRes.error) throw chargesRes.error;

  const inRange = (iso: string) => {
    const d = lusakaDate(iso);
    return d >= fromISO && d <= toISO;
  };
  const splitDesc = (desc: string | null) => {
    const [head, ...rest] = (desc ?? '').split(' · Notes:');
    return { head: head.trim(), notes: rest.length > 0 ? rest.join(' · Notes:').trim() : undefined };
  };

  const out: EventBillDetail[] = [];
  for (const p of (paymentsRes.data ?? []) as {
    invoice: string | null; guest_name: string | null; description: string | null;
    method: string | null; amount: number; recorded_at: string;
  }[]) {
    if (!inRange(p.recorded_at)) continue;
    const { head, notes } = splitDesc(p.description);
    if (!head) continue;
    out.push({
      head,
      notes,
      guestName: p.guest_name ?? undefined,
      invoice: p.invoice ?? undefined,
      method: p.method ?? undefined,
      amount: Number(p.amount),
    });
  }
  for (const c of (chargesRes.data ?? []) as {
    description: string | null; items: { name: string; qty: number; price: number }[] | null;
    amount: number; created_at: string;
    bookings?: { guest_name?: string } | { guest_name?: string }[] | null;
  }[]) {
    if (!inRange(c.created_at)) continue;
    const { head, notes } = splitDesc(c.description);
    if (!head) continue;
    out.push({
      head,
      notes,
      guestName: firstOf(c.bookings)?.guest_name ?? undefined,
      amount: Number(c.amount),
      items: c.items ?? undefined,
    });
  }
  return out;
}

export async function fetchDayReport(dateISO: string): Promise<DayReport> {
  const [roomsRes, bookingsRes, paymentsRes, chargesRes, ordersRes, prices, walkinCategories] = await Promise.all([
    supabase.from('rooms').select('id, locations ( name )'),
    supabase
      .from('bookings')
      .select('id, status, expected_arrival, checkout_at, checked_in_at, checked_out_at, stays (room_id, starts_at, ends_at)')
      .neq('status', 'cancelled'),
    supabase.from('payments').select('id, amount, method, recorded_at, voided, kind, invoice, description, booking_id'),
    supabase.from('charges').select('amount, category, description, items, created_at, voided'),
    supabase.from('restaurant_orders').select('amount, created_at, items'),
    fetchPriceList(),
    fetchWalkinCategories(),
  ]);
  if (roomsRes.error) throw roomsRes.error;
  if (bookingsRes.error) throw bookingsRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (chargesRes.error) throw chargesRes.error;
  if (ordersRes.error) throw ordersRes.error;

  const rooms = (roomsRes.data ?? []) as {
    id: number;
    locations?: { name?: string } | { name?: string }[] | null;
  }[];
  const bookings = (bookingsRes.data ?? []) as {
    status: string;
    expected_arrival: string;
    checkout_at: string;
    checked_in_at: string | null;
    checked_out_at: string | null;
    stays?: { room_id: number; starts_at: string; ends_at: string }[] | null;
  }[];
  const payments = (paymentsRes.data ?? []) as {
    id?: number; amount: number; method: string | null; recorded_at: string; voided: boolean;
    kind?: string; invoice?: string | null; description?: string | null;
    booking_id?: number | null;
  }[];
  const charges = (chargesRes.data ?? []) as {
    amount: number; category?: string; description?: string; created_at: string; voided: boolean;
    items?: { name: string; qty: number; price: number }[] | null;
  }[];
  const orders = (ordersRes.data ?? []) as MoneyOrderRow[];

  // Rooms sold for the night starting on the chosen date
  const roomLoc = new Map<number, string>();
  const locTotals = new Map<string, number>();
  for (const r of rooms) {
    const loc = firstOf(r.locations)?.name ?? 'Rooms';
    roomLoc.set(r.id, loc);
    locTotals.set(loc, (locTotals.get(loc) ?? 0) + 1);
  }
  const soldRoomIds = new Set<number>();
  for (const b of bookings) {
    for (const st of b.stays ?? []) {
      if (lusakaDate(st.starts_at) <= dateISO && dateISO < lusakaDate(st.ends_at)) {
        soldRoomIds.add(st.room_id);
      }
    }
  }
  const soldPerLoc = new Map<string, number>();
  for (const id of soldRoomIds) {
    const loc = roomLoc.get(id);
    if (loc) soldPerLoc.set(loc, (soldPerLoc.get(loc) ?? 0) + 1);
  }

  // Guest flow for the date — numerator and denominator are the SAME set:
  // an arrival counts when its expected arrival is this date AND a check-in
  // was recorded; a departure counts when checkout is due this date AND a
  // check-out was recorded. Pending = still outstanding; late = checked out
  // after the due date.
  const arrivals = bookings.filter((b) => lusakaDate(b.expected_arrival) === dateISO);
  const departuresDueList = bookings.filter((b) => lusakaDate(b.checkout_at) === dateISO);
  const departuresDoneList = departuresDueList.filter((b) => b.checked_out_at);
  const arrivalsPending = arrivals.filter((b) => !b.checked_in_at).length;
  const departuresPending = departuresDueList.length - departuresDoneList.length;
  const departuresLate = departuresDoneList.filter(
    (b) => b.checked_out_at && lusakaDate(b.checked_out_at) > dateISO,
  ).length;

  // --- Money by area (shared with the Finance tab's area figures) ---
  const dayPayments = payments.filter((p) => !p.voided && lusakaDate(p.recorded_at) === dateISO);
  const stayWeights = await fetchStayLocationWeights(
    dayPayments.map((p) => p.booking_id ?? -1),
  );
  const areas = splitMoneyByArea(
    dayPayments,
    charges.filter((c) => !c.voided && lusakaDate(c.created_at) === dateISO),
    orders.filter((o) => lusakaDate(o.created_at) === dateISO),
    prices,
    stayWeights,
    walkinCategories,
  );

  return {
    date: dateISO,
    roomsTotal: rooms.length,
    roomsSold: soldRoomIds.size,
    soldByLoc: [...locTotals.entries()].map(([loc, total]) => ({
      loc, sold: soldPerLoc.get(loc) ?? 0, total,
    })),
    arrivalsExpected: arrivals.length,
    arrivalsCheckedIn: arrivals.length - arrivalsPending,
    arrivalsPending,
    departuresDue: departuresDueList.length,
    departuresDone: departuresDoneList.length,
    departuresPending,
    departuresLate,
    ...areas,
  };
}

// ---------------------------------------------------------------------------
// Room billing — folio charges, menu items, services, walk-in payments
// ---------------------------------------------------------------------------

const money = (n: number) => `K${Number(n).toLocaleString()}`;
const lusakaDateTime = (iso: string) =>
  `${new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' })} ${lusakaTime(iso)}`;

// --- Menu items (bar & restaurant staff manage their own menu) ---------------

export async function fetchMenuItems(): Promise<MenuItem[]> {
  const { data, error } = await supabase
    .from('menu_items')
    .select('id, name, section, price, active')
    .order('section')
    .order('name');
  if (error) throw error;
  return (data ?? []) as MenuItem[];
}

export async function saveMenuItem(input: {
  id?: number;
  name: string;
  section: 'restaurant' | 'bar';
  price: number;
  active?: boolean;
}): Promise<string | null> {
  const row = {
    name: input.name.trim(),
    section: input.section,
    price: input.price,
    active: input.active ?? true,
  };
  const { error } = input.id
    ? await supabase.from('menu_items').update(row).eq('id', input.id)
    : await supabase.from('menu_items').insert(row);
  if (error) return error.message;
  pingActivity();
  return null;
}

// Add Zambia-inspired sample beverages without overwriting existing menu pricing.
export async function seedTestBarMenu(): Promise<string | null> {
  const samples = [
    { name: 'Coca-Cola (bottle)', section: 'bar', price: 15, active: true },
    { name: 'Fanta Orange (bottle)', section: 'bar', price: 15, active: true },
    { name: 'Sprite (bottle)', section: 'bar', price: 15, active: true },
    { name: 'Sparletta (bottle)', section: 'bar', price: 15, active: true },
    { name: 'Bottled Water', section: 'bar', price: 25, active: true },
    { name: 'Maheu (bottle)', section: 'bar', price: 15, active: true },
    { name: 'Munkoyo (traditional drink)', section: 'bar', price: 20, active: true },
    { name: 'Mosi Lager (bottle)', section: 'bar', price: 35, active: true },
    { name: 'Castle Lager (bottle)', section: 'bar', price: 35, active: true },
    { name: 'Eagle Lager (bottle)', section: 'bar', price: 35, active: true },
    { name: 'Chibuku Shake-Shake (bottle)', section: 'bar', price: 20, active: true },
    { name: 'Kachasu (single)', section: 'bar', price: 35, active: true },
    { name: 'Whisky (single)', section: 'bar', price: 60, active: true },
    { name: 'Vodka (single)', section: 'bar', price: 50, active: true },
    { name: 'Gin (single)', section: 'bar', price: 50, active: true },
    { name: 'Brandy (single)', section: 'bar', price: 50, active: true },
  ];
  const { error } = await supabase
    .from('menu_items')
    .upsert(samples, { onConflict: 'name,section', ignoreDuplicates: true });
  if (error) return error.message;
  pingActivity();
  return null;
}

export interface RestaurantOrder {
  id: number;
  orderNumber: string;
  invoice: string;
  bookingId?: number;
  items: BillLine[];
  amount: number;
  paymentMethod: string;
  status: 'pending' | 'served';
  createdBy: string;
  createdAt: string;
  servedBy?: string;
  servedAt?: string;
  guest?: string;
  room?: string;
}

export async function createRestaurantFoodOrder(input: {
  items: { id: number; qty: number }[];
  method: string;
  bookingId?: number;
}): Promise<{ id: number; orderNumber: string; invoice: string; amount: number; items: BillLine[] } | { error: string }> {
  const { data, error } = await supabase.rpc('create_restaurant_food_order', {
    p_items: input.items,
    p_method: input.method,
    p_booking_id: input.bookingId ?? null,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.message.includes('create_restaurant_food_order')) {
      return { error: 'Food order database setup is missing or its schema cache is stale. Run supabase/restaurant-orders.sql, then reload the app.' };
    }
    return { error: error.message };
  }
  const result = data as {
    id?: number;
    order_number?: string;
    invoice?: string;
    amount?: number;
    items?: BillLine[];
    error?: string;
  } | null;
  if (!result || result.error) return { error: result?.error ?? 'Food order could not be created' };
  pingActivity();
  return {
    id: Number(result.id),
    orderNumber: result.order_number ?? '',
    invoice: result.invoice ?? '',
    amount: Number(result.amount),
    items: result.items ?? [],
  };
}

export async function fetchRestaurantOrders(): Promise<RestaurantOrder[]> {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
  const startAt = new Date(`${today}T00:00:00+02:00`).toISOString();
  const endAt = new Date(`${nextDate(today)}T00:00:00+02:00`).toISOString();
  const fields = 'id, order_number, invoice, booking_id, items, amount, payment_method, status, created_by, created_at, served_by, served_at, creator:users!restaurant_orders_created_by_fkey ( name ), served_staff:users!restaurant_orders_served_by_fkey ( name ), bookings ( guest_name, stays ( rooms ( number ) ) )';
  const [pendingResult, servedResult] = await Promise.all([
    supabase
      .from('restaurant_orders')
      .select(fields)
      .eq('status', 'pending')
      .order('created_at', { ascending: true }),
    supabase
      .from('restaurant_orders')
      .select(fields)
      .eq('status', 'served')
      .gte('served_at', startAt)
      .lt('served_at', endAt)
      .order('served_at', { ascending: false }),
  ]);
  if (pendingResult.error) throw pendingResult.error;
  if (servedResult.error) throw servedResult.error;
  return [...(pendingResult.data ?? []), ...(servedResult.data ?? [])].map((order) => {
    const row = order as unknown as {
      id: number;
      order_number: string;
      invoice: string;
      booking_id: number | null;
      items: BillLine[];
      amount: number;
      payment_method: string;
      status: 'pending' | 'served';
      created_by: string;
      created_at: string;
      served_by: string | null;
      served_at: string | null;
      creator?: { name?: string } | { name?: string }[] | null;
      served_staff?: { name?: string } | { name?: string }[] | null;
      bookings?: {
        guest_name: string;
        stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
      } | {
        guest_name: string;
        stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
      }[] | null;
    };
    const booking = firstOf(row.bookings);
    const rooms = (booking?.stays ?? [])
      .map((stay) => firstOf(stay.rooms)?.number)
      .filter((number): number is string => Boolean(number));
    return {
      id: row.id,
      orderNumber: row.order_number,
      invoice: row.invoice,
      bookingId: row.booking_id ?? undefined,
      items: row.items ?? [],
      amount: Number(row.amount),
      paymentMethod: row.payment_method,
      status: row.status,
      createdBy: firstOf(row.creator)?.name ?? 'Staff member',
      createdAt: row.created_at,
      servedBy: firstOf(row.served_staff)?.name,
      servedAt: row.served_at ?? undefined,
      guest: booking?.guest_name,
      room: rooms.join(', ') || undefined,
    };
  });
}

export async function markRestaurantOrderServed(orderId: number): Promise<string | null> {
  const { data, error } = await supabase.rpc('mark_restaurant_order_served', {
    p_order_id: orderId,
  });
  if (error) return error.message;
  const result = data as { error?: string } | null;
  if (result?.error) return result.error;
  pingActivity();
  return null;
}

// --- Conferences: dated events surfaced on calendars, alerts, and grids -----

export interface ConferenceEvent {
  id: number;
  name: string;
  venue: string;
  eventDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD — last day of a multi-day event; defaults to eventDate
  clientName?: string;
  amount?: number;
  invoice?: string;
  notes?: string;
}

// Last day the conference runs — single-day events end on their start date
export const confEndISO = (c: { eventDate: string; endDate?: string }) => c.endDate ?? c.eventDate;

function mapConference(row: {
  id: number; name: string; venue: string; event_date: string; end_date?: string | null;
  client_name: string | null; amount: number | null; invoice: string | null; notes?: string | null;
}): ConferenceEvent {
  return {
    id: row.id,
    name: row.name,
    venue: row.venue,
    eventDate: row.event_date,
    endDate: row.end_date ?? undefined,
    clientName: row.client_name ?? undefined,
    amount: row.amount === null ? undefined : Number(row.amount),
    invoice: row.invoice ?? undefined,
    notes: row.notes ?? undefined,
  };
}

// Conferences overlapping [fromISO, toISO] — the table is tiny, so fetch all
// and keep the ones whose event..end range touches the window
export async function fetchConferences(fromISO: string, toISO: string): Promise<ConferenceEvent[]> {
  const { data, error } = await supabase
    .from('conferences')
    .select('id, name, venue, event_date, end_date, client_name, amount, invoice, notes')
    .order('event_date');
  if (error) throw error;
  return (data ?? [])
    .map(mapConference)
    .filter((c) => c.eventDate <= toISO && confEndISO(c) >= fromISO);
}

export async function recordConference(input: {
  name: string;
  venue: string;
  eventDate: string;
  endDate?: string;
  clientName?: string;
  amount?: number;
  invoice?: string;
  notes?: string;
}): Promise<string | null> {
  const { error } = await supabase.from('conferences').insert({
    name: input.name.trim(),
    venue: input.venue,
    event_date: input.eventDate,
    end_date: input.endDate?.trim() || null,
    client_name: input.clientName?.trim() || null,
    amount: input.amount ?? null,
    invoice: input.invoice ?? null,
    notes: input.notes?.trim() || null,
    created_by: currentUser?.id ?? null,
  });
  if (error) return error.message;
  pingActivity();
  return null;
}

// Remove a recorded conference from the calendar (the payment/booking it was
// attached to is untouched — this only deletes the calendar entry)
export async function deleteConference(id: number, label: string): Promise<string | null> {
  const { error } = await supabase.from('conferences').delete().eq('id', id);
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `conference removed: ${label}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

// --- Conference bills: extra charges on a conference folio, settled as one ---
// event payment. The conference fee itself is recorded at creation; these are
// the food/drink/custom bills added afterwards from the conference detail view.

export interface ConferenceBill {
  id: number;
  conferenceId: number;
  description: string;
  items?: BillLine[];
  amount: number;
  settled: boolean;
  paymentInvoice?: string;
  createdAt: string;
}

export async function fetchConferenceBills(conferenceId: number): Promise<ConferenceBill[]> {
  const { data, error } = await supabase
    .from('conference_bills')
    .select('id, conference_id, description, items, amount, settled, payment_invoice, created_at')
    .eq('conference_id', conferenceId)
    .eq('voided', false)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const r = row as {
      id: number; conference_id: number; description: string;
      items: BillLine[] | null; amount: number; settled: boolean;
      payment_invoice: string | null; created_at: string;
    };
    return {
      id: r.id,
      conferenceId: r.conference_id,
      description: r.description,
      items: r.items ?? undefined,
      amount: Number(r.amount),
      settled: r.settled,
      paymentInvoice: r.payment_invoice ?? undefined,
      createdAt: r.created_at,
    };
  });
}

// Unsettled bill totals keyed by conference — feeds the "owes" badges and
// alerts so unpaid conference folios surface outside the detail view
export async function fetchUnsettledConferenceBills(): Promise<Map<number, number>> {
  const { data, error } = await supabase
    .from('conference_bills')
    .select('conference_id, amount')
    .eq('settled', false)
    .eq('voided', false);
  if (error) throw error;
  const totals = new Map<number, number>();
  for (const r of data ?? []) {
    const id = r.conference_id as number;
    totals.set(id, (totals.get(id) ?? 0) + Number(r.amount));
  }
  return totals;
}

export async function addConferenceBill(input: {
  conferenceId: number;
  lines: BillLine[];
  note?: string;
}): Promise<string | null> {
  const amount = input.lines.reduce((s, l) => s + l.qty * l.price, 0);
  if (amount === 0 || input.lines.length === 0) return 'Add at least one item';
  const lineDescription = input.lines
    .map((l) => (l.qty > 1 ? `${l.qty}× ${l.name}` : l.name))
    .join(', ');
  const description = [
    lineDescription,
    input.note?.trim() ? `Notes: ${input.note.trim()}` : '',
  ].filter(Boolean).join(' · ');
  const { error } = await supabase.from('conference_bills').insert({
    conference_id: input.conferenceId,
    description,
    amount,
    items: input.lines,
    created_by: currentUser?.id ?? null,
  });
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `conference bill: ${money(amount)} — ${description}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

// Clear the conference folio: one event payment covering every unsettled bill,
// then mark those bills settled against the issued invoice.
export async function settleConferenceBills(input: {
  conferenceId: number;
  conferenceLabel: string;
  guestName: string;
  amount: number;
  method: string;
  invoiceNumber?: string;
  itemTexts: string[];
}): Promise<{ invoice: string } | { error: string }> {
  const description = [
    `Conference - ${input.conferenceLabel}`,
    ...input.itemTexts,
  ].join(', ');
  const result = await recordWalkinPayment({
    guestName: input.guestName,
    description,
    amount: input.amount,
    method: input.method,
    category: 'event',
    invoiceNumber: input.invoiceNumber,
  });
  if ('error' in result) return result;
  const { error } = await supabase
    .from('conference_bills')
    .update({ settled: true, payment_invoice: result.invoice })
    .eq('conference_id', input.conferenceId)
    .eq('settled', false)
    .eq('voided', false);
  if (error) return { error: `Payment ${result.invoice} recorded, but marking bills settled failed: ${error.message}` };
  // Ping AFTER the settle commits — the payment's own ping inside
  // recordWalkinPayment fires too early for unsettled-bill totals
  pingActivity();
  return result;
}

// --- Services: activities + events & conference (reception manages) ----------

export async function fetchServices(category?: 'activity' | 'event'): Promise<Service[]> {
  let q = supabase.from('services').select('id, name, category, price, active').order('name');
  if (category) q = q.eq('category', category);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Service[];
}

export async function saveService(input: {
  id?: number;
  name: string;
  category: 'activity' | 'event';
  price: number;
  active?: boolean;
}): Promise<string | null> {
  const row = {
    name: input.name.trim(),
    category: input.category,
    price: input.price,
    active: input.active ?? true,
  };
  const { error } = input.id
    ? await supabase.from('services').update(row).eq('id', input.id)
    : await supabase.from('services').insert(row);
  if (error) return error.message;
  pingActivity();
  return null;
}

// --- In-house guests: checked-in bookings with their extras balance ----------

export async function fetchInHouseGuests(): Promise<InHouseGuest[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, invoice, guest_name, stays (room_id, rooms ( number, locations ( name ) )), payments (amount, method, recorded_at, voided, kind, settled_by:users!payments_recorded_by_fkey ( name )), charges (amount, voided)')
    .eq('status', 'checked_in')
    .order('guest_name');
  if (error) throw error;

  const guests: InHouseGuest[] = [];
  for (const b of data ?? []) {
    const row = b as unknown as {
      id: number; invoice: string | null; guest_name: string;
      stays: { room_id: number; rooms: { number: string; locations: { name: string } | null } | null }[] | null;
      payments: {
        amount: number; method: string; recorded_at: string; voided: boolean; kind?: string;
        settled_by?: { name?: string } | { name?: string }[] | null;
      }[] | null;
      charges: { amount: number; voided: boolean }[] | null;
    };
    const latestSettlement = (row.payments ?? [])
      .filter((payment) => !payment.voided && payment.kind === 'extra')
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0];
    const extrasTotal = (row.charges ?? [])
      .filter((charge) => !charge.voided)
      .reduce((sum, charge) => sum + Number(charge.amount), 0);
    for (const stay of row.stays ?? []) {
      const room = firstOf(stay.rooms);
      guests.push({
        bookingId: row.id,
        invoice: row.invoice ?? `ROOM-${row.id}`,
        guest: row.guest_name,
        room: room?.number ?? `#${stay.room_id}`,
        roomId: stay.room_id,
        location: firstOf(room?.locations)?.name ?? '',
        balance: extrasBalance(row),
        extrasTotal,
        lastSettlementAmount: latestSettlement ? Number(latestSettlement.amount) : undefined,
        lastSettlementMethod: latestSettlement?.method,
        lastSettlementAt: latestSettlement?.recorded_at,
        lastSettledBy: firstOf(latestSettlement?.settled_by)?.name,
      });
    }
  }
  return guests;
}

// --- Charges (room bills) ----------------------------------------------------

// Attach a bill to a room: one charge row + an activity_log entry that the
// reception desk sees live ("they added a meal, balance is now X").
export async function addRoomCharge(input: {
  bookingId: number;
  roomLabel: string;
  guest: string;
  category: ChargeCategory;
  lines: BillLine[];
  note?: string;
}): Promise<string | null> {
  const amount = input.lines.reduce((s, l) => s + l.qty * l.price, 0);
  // Negative amounts are legitimate (discount rows); only empty/zero is invalid
  if (amount === 0 || input.lines.length === 0) return 'Add at least one item';
  const lineDescription = input.lines
    .map((l) => (l.qty > 1 ? `${l.qty}× ${l.name}` : l.name))
    .join(', ');
  const description = [
    lineDescription,
    input.note?.trim() ? `Notes: ${input.note.trim()}` : '',
  ].filter(Boolean).join(' · ');
  const { error } = await supabase.from('charges').insert({
    booking_id: input.bookingId,
    category: input.category,
    description,
    amount,
    items: input.lines,
    added_by: currentUser?.id ?? null,
  });
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `room charge: ${money(amount)} — ${input.roomLabel} · ${input.guest} · ${description}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    booking_id: input.bookingId,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

export async function voidCharge(id: number, reason: string, label: string, bookingId?: number): Promise<string | null> {
  const { error } = await supabase
    .from('charges')
    .update({ voided: true, void_reason: reason || null, voided_by: currentUser?.id ?? null, voided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `charge voided: ${label}${reason ? ` (${reason})` : ''}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    booking_id: bookingId ?? null,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

export async function fetchChargesForBooking(bookingId: number): Promise<Charge[]> {
  const { data, error } = await supabase
    .from('charges')
    .select('id, booking_id, category, description, amount, items, created_at, voided, void_reason, added_by, added_by_user:users!charges_added_by_fkey ( name )')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((c) => {
    const row = c as unknown as {
      id: number; booking_id: number; category: ChargeCategory; description: string;
      amount: number; items: BillLine[] | null; created_at: string;
      voided: boolean; void_reason: string | null;
      added_by_user?: { name?: string } | { name?: string }[] | null;
    };
    return {
      id: row.id,
      bookingId: row.booking_id,
      category: row.category,
      description: row.description,
      amount: Number(row.amount),
      items: row.items ?? null,
      addedBy: firstOf(row.added_by_user)?.name ?? undefined,
      createdAt: row.created_at,
      voided: row.voided,
      voidReason: row.void_reason ?? undefined,
    };
  });
}

// Full folio for a booking — the record detail modal: accommodation + extras
export async function fetchBookingFolio(bookingId: number): Promise<BookingFolio | null> {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, invoice, guest_name, guest_phone, status, expected_arrival, checkout_at, stays (room_id, rooms ( number, nightly_rate, locations ( name ) )), payments (amount, voided, kind)')
    .eq('id', bookingId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const b = data as unknown as {
    id: number; invoice: string | null; guest_name: string; guest_phone: string | null;
    status: string; expected_arrival: string; checkout_at: string;
    stays: { room_id: number; rooms: { number: string; nightly_rate: number | null; locations: { name: string } | null } | null }[] | null;
    payments: { amount: number; voided: boolean; kind?: string }[] | null;
  };
  const charges = await fetchChargesForBooking(bookingId);
  const stay = b.stays?.[0];
  const room = firstOf(stay?.rooms);
  // Multi-room bookings share one folio — list every room on it
  const roomLabel = (b.stays ?? []).length > 1
    ? (b.stays ?? []).map((s) => firstOf(s.rooms)?.number ?? `#${s.room_id}`).join(', ')
    : (room?.number ?? (stay ? `#${stay.room_id}` : '—'));
  const live = (b.payments ?? []).filter((p) => !p.voided);
  const accommodation = live.filter((p) => p.kind === 'room' || p.kind === undefined).reduce((s, p) => s + Number(p.amount), 0);
  const extrasPaid = live.filter((p) => p.kind === 'extra').reduce((s, p) => s + Number(p.amount), 0);
  const chargesTotal = charges.filter((c) => !c.voided).reduce((s, c) => s + c.amount, 0);
  const folioNights = Math.max(1, Math.round((new Date(b.checkout_at).getTime() - new Date(b.expected_arrival).getTime()) / DAY_MS));
  const expectedTotal = (b.stays ?? []).reduce(
    (s, st) => s + (Number(firstOf(st.rooms)?.nightly_rate) || 0) * folioNights,
    0,
  );
  return {
    bookingId: b.id,
    guest: b.guest_name,
    phone: b.guest_phone ?? '',
    invoice: b.invoice ?? '',
    status: b.status === 'checked_in' ? 'In house' : b.status === 'checked_out' ? 'Completed' : 'Booked',
    room: roomLabel,
    location: firstOf(room?.locations)?.name ?? '',
    checkIn: lusakaDateTime(b.expected_arrival),
    nights: folioNights,
    accommodation,
    discount: expectedTotal > accommodation ? expectedTotal - accommodation : 0,
    extrasPaid,
    charges,
    chargesTotal,
    grandTotal: accommodation + chargesTotal,
    outstanding: Math.max(0, chargesTotal - extrasPaid),
  };
}

// --- Payments: walk-in clients + extras settlements --------------------------

// A client with no booking pays for an activity, event, or reception sale.
export async function recordWalkinPayment(input: {
  guestName: string;
  description: string;
  amount: number;
  method: string;
  category: 'activity' | 'event' | 'restaurant' | 'bar' | 'sale';
  invoiceNumber?: string;
}): Promise<{ invoice: string } | { error: string }> {
  const issuedAt = new Date().toISOString();
  const invoicePrefix = {
    activity: 'ACT',
    event: 'EVT',
    restaurant: 'RST',
    bar: 'BAR',
    sale: 'POS',
  }[input.category];
  const datePart = lusakaDate(issuedAt).replace(/-/g, '');
  const invoice = input.invoiceNumber?.trim()
    || `${invoicePrefix}-${datePart}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const row = {
    booking_id: null,
    amount: input.amount,
    method: input.method,
    invoice,
    guest_name: input.guestName.trim() || null,
    description: input.description,
    kind: 'walk-in',
    recorded_by: currentUser?.id ?? null,
    category: input.category,
  };
  // payments.category arrives with the sale-category migration — retry
  // without it on older databases so a sale never fails over the column
  let { error } = await supabase.from('payments').insert(row);
  if (error) {
    const { category: _category, ...legacyRow } = row;
    ({ error } = await supabase.from('payments').insert(legacyRow));
  }
  if (error) return { error: error.message };
  await supabase.from('activity_log').insert({
    action: `payment: ${invoice} · ${money(input.amount)} — ${input.guestName.trim() || 'Walk-in'} · ${input.description} · ${input.method}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    user_id: currentUser?.id,
  });
  pingActivity();
  return { invoice };
}

// An in-house guest settles (part of) their extras balance — cash-in, not new
// revenue (the charge already counted when it was added).
export async function recordExtraPayment(input: {
  bookingId: number;
  roomLabel: string;
  guest: string;
  amount: number;
  method: string;
}): Promise<string | null> {
  const { error } = await supabase.from('payments').insert({
    booking_id: input.bookingId,
    amount: input.amount,
    method: input.method,
    description: 'Extras settlement',
    kind: 'extra',
    recorded_by: currentUser?.id ?? null,
  });
  if (error) return error.message;
  await supabase.from('activity_log').insert({
    action: `extras paid: ${money(input.amount)} — ${input.roomLabel} · ${input.guest} · ${input.method}${currentUser ? ` — by ${currentUser.name}` : ''}`,
    booking_id: input.bookingId,
    user_id: currentUser?.id,
  });
  pingActivity();
  return null;
}

// Today's charges — the bar & restaurant "today's bills" list
export interface RecentCharge extends Charge {
  roomLabel: string;
}

export async function fetchRecentCharges(dateStr: string): Promise<RecentCharge[]> {
  const { data, error } = await supabase
    .from('charges')
    .select('id, booking_id, category, description, amount, items, created_at, voided, void_reason, added_by, added_by_user:users!charges_added_by_fkey ( name ), bookings ( guest_name, stays ( rooms ( number ) ) )')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? [])
    .filter((c) => lusakaDate(c.created_at) === dateStr)
    .map((c) => {
      const row = c as unknown as {
        id: number; booking_id: number; category: ChargeCategory; description: string;
        amount: number; items: BillLine[] | null; created_at: string;
        voided: boolean; void_reason: string | null;
        added_by_user?: { name?: string } | { name?: string }[] | null;
        bookings?: { guest_name: string; stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null } | null;
      };
      const stay = row.bookings?.stays?.[0];
      const roomNum = firstOf(stay?.rooms)?.number;
      const roomLabel = roomNum ? `${roomNum} · ${row.bookings?.guest_name ?? ''}` : (row.bookings?.guest_name ?? '');
      return {
        id: row.id,
        bookingId: row.booking_id,
        category: row.category,
        description: row.description,
        amount: Number(row.amount),
        items: row.items ?? null,
        addedBy: firstOf(row.added_by_user)?.name ?? undefined,
        createdAt: row.created_at,
        voided: row.voided,
        voidReason: row.void_reason ?? undefined,
        roomLabel,
      };
    });
}

export interface BarRestaurantFinanceEntry {
  id: string;
  at: string;
  source: 'Walk-in sale' | 'Room folio';
  guest: string;
  room: string;
  category: 'bar' | 'restaurant' | 'mixed';
  description: string;
  invoice: string;
  method: string;
  amount: number;
  voided: boolean;
}

function nextDate(dateStr: string): string {
  const next = new Date(`${dateStr}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

// Bar & Restaurant sales only: in-house bar/restaurant charges plus paid POS sales.
export async function fetchBarRestaurantFinance(from: string, to: string): Promise<BarRestaurantFinanceEntry[]> {
  const startAt = new Date(`${from}T00:00:00+02:00`).toISOString();
  const endAt = new Date(`${nextDate(to)}T00:00:00+02:00`).toISOString();
  const [chargesRes, salesRes] = await Promise.all([
    supabase
      .from('charges')
      .select('id, booking_id, category, description, amount, created_at, voided, bookings ( guest_name, invoice, stays ( rooms ( number ) ) )')
      .in('category', ['bar', 'restaurant'])
      .gte('created_at', startAt)
      .lt('created_at', endAt)
      .order('created_at', { ascending: false }),
    supabase
      .from('payments')
      .select('id, invoice, amount, method, description, guest_name, recorded_at, voided')
      .eq('kind', 'walk-in')
      .or('invoice.like.POS-%,invoice.like.FOOD-%')
      .gte('recorded_at', startAt)
      .lt('recorded_at', endAt)
      .order('recorded_at', { ascending: false }),
  ]);
  if (chargesRes.error) throw chargesRes.error;
  if (salesRes.error) throw salesRes.error;

  const roomEntries: BarRestaurantFinanceEntry[] = (chargesRes.data ?? []).map((charge) => {
    const row = charge as unknown as {
      id: number;
      booking_id: number;
      category: 'bar' | 'restaurant';
      description: string;
      amount: number;
      created_at: string;
      voided: boolean;
      bookings?: {
        guest_name: string;
        invoice: string | null;
        stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
      } | {
        guest_name: string;
        invoice: string | null;
        stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
      }[] | null;
    };
    const booking = firstOf(row.bookings);
    const roomNames = (booking?.stays ?? [])
      .map((stay) => firstOf(stay.rooms)?.number)
      .filter((room): room is string => Boolean(room));
    return {
      id: `charge-${row.id}`,
      at: row.created_at,
      source: 'Room folio',
      guest: booking?.guest_name ?? 'In-house guest',
      room: roomNames.join(', ') || 'Room folio',
      category: row.category,
      description: row.description,
      invoice: booking?.invoice ?? '',
      method: 'On room folio',
      amount: Number(row.amount),
      voided: row.voided,
    };
  });

  const walkInEntries: BarRestaurantFinanceEntry[] = (salesRes.data ?? []).map((sale) => {
    const row = sale as {
      id: number;
      invoice: string | null;
      amount: number;
      method: string;
      description: string | null;
      guest_name: string | null;
      recorded_at: string;
      voided: boolean;
    };
    const description = row.description ?? 'Bar & Restaurant sale';
    const hasBarItems = description.includes('(bar)');
    const hasRestaurantItems = description.includes('(restaurant)');
    const category = hasBarItems && hasRestaurantItems
      ? 'mixed'
      : hasRestaurantItems ? 'restaurant' : 'bar';
    return {
      id: `sale-${row.id}`,
      at: row.recorded_at,
      source: 'Walk-in sale',
      guest: row.guest_name || 'Walk-in',
      room: 'Counter',
      category,
      description,
      invoice: row.invoice ?? '',
      method: row.method,
      amount: Number(row.amount),
      voided: row.voided,
    };
  });

  return [...roomEntries, ...walkInEntries].sort((a, b) => b.at.localeCompare(a.at));
}

export interface ActivitySale {
  id: string;
  at: string;
  source: 'Walk-in sale' | 'Room folio';
  client: string;
  room: string;
  description: string;
  invoice: string;
  method: string;
  amount: number;
  voided: boolean;
}

// Activities desk "sold today": walk-in activity payments plus in-house room
// charges billed under the activity category, merged newest-first for one
// Lusaka date. New payments carry payments.category so any invoice prefix
// works; the ACT- prefix fallback covers rows from before the migration.
export async function fetchActivitySales(dateISO: string): Promise<ActivitySale[]> {
  const paymentsQuery = async () => {
    const withCategory = await supabase
      .from('payments')
      .select('id, invoice, amount, method, description, guest_name, recorded_at, voided, category')
      .eq('kind', 'walk-in')
      .or('category.eq.activity,invoice.like.ACT-%')
      .order('recorded_at', { ascending: false });
    if (!withCategory.error) return withCategory;
    // payments.category doesn't exist yet — the sale-category migration
    // hasn't been run, so fall back to the invoice prefix alone
    return supabase
      .from('payments')
      .select('id, invoice, amount, method, description, guest_name, recorded_at, voided')
      .eq('kind', 'walk-in')
      .like('invoice', 'ACT-%')
      .order('recorded_at', { ascending: false });
  };
  const [chargesRes, salesRes] = await Promise.all([
    supabase
      .from('charges')
      .select('id, booking_id, category, description, amount, created_at, voided, bookings ( guest_name, invoice, stays ( rooms ( number ) ) )')
      .eq('category', 'activity')
      .order('created_at', { ascending: false }),
    paymentsQuery(),
  ]);
  if (chargesRes.error) throw chargesRes.error;
  if (salesRes.error) throw salesRes.error;

  const roomEntries: ActivitySale[] = (chargesRes.data ?? [])
    .filter((c) => lusakaDate((c as { created_at: string }).created_at) === dateISO)
    .map((charge) => {
      const row = charge as unknown as {
        id: number;
        description: string;
        amount: number;
        created_at: string;
        voided: boolean;
        bookings?: {
          guest_name: string;
          invoice: string | null;
          stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
        } | {
          guest_name: string;
          invoice: string | null;
          stays?: { rooms?: { number: string } | { number: string }[] | null }[] | null;
        }[] | null;
      };
      const booking = firstOf(row.bookings);
      const roomNames = (booking?.stays ?? [])
        .map((stay) => firstOf(stay.rooms)?.number)
        .filter((room): room is string => Boolean(room));
      return {
        id: `charge-${row.id}`,
        at: row.created_at,
        source: 'Room folio',
        client: booking?.guest_name ?? 'In-house guest',
        room: roomNames.join(', ') || 'Room folio',
        description: row.description,
        invoice: booking?.invoice ?? '',
        method: 'On room folio',
        amount: Number(row.amount),
        voided: row.voided,
      };
    });

  const walkInEntries: ActivitySale[] = (salesRes.data ?? [])
    .filter((p) => lusakaDate((p as { recorded_at: string }).recorded_at) === dateISO)
    .map((sale) => {
      const row = sale as {
        id: number;
        invoice: string | null;
        amount: number;
        method: string;
        description: string | null;
        guest_name: string | null;
        recorded_at: string;
        voided: boolean;
      };
      return {
        id: `sale-${row.id}`,
        at: row.recorded_at,
        source: 'Walk-in sale',
        client: row.guest_name || 'Walk-in',
        room: 'Counter',
        description: row.description ?? 'Activity sale',
        invoice: row.invoice ?? '',
        method: row.method,
        amount: Number(row.amount),
        voided: row.voided,
      };
    });

  return [...roomEntries, ...walkInEntries].sort((a, b) => b.at.localeCompare(a.at));
}

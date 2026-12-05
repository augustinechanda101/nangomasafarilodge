export type BarKind = 'checkedIn' | 'awaiting' | 'hold' | 'overdue' | 'inspect';

// A dated room block (hold / maintenance / unavailable) — the window it
// actually covers, so grids can stop the "out of service" flag where it ends
// instead of stretching it across every future day
export interface RoomBlock { starts_at: string; ends_at: string; state: string }
export interface GridRoom { id?: number; name: string; state: string; type?: string; rate?: number; location?: string; blocks?: RoomBlock[] }

// Does a block window cover calendar day `dayISO`'s sellable night
// ([day 14:00 → next day 10:00] — the same convention booking stays use)?
export function blocksCoverDay(blocks: RoomBlock[] | undefined, dayISO: string): boolean {
  if (!blocks?.length) return false;
  const nightStart = new Date(`${dayISO}T14:00:00`);
  const nightEnd = new Date(`${dayISO}T00:00:00`);
  nightEnd.setDate(nightEnd.getDate() + 1);
  nightEnd.setHours(10, 0, 0, 0);
  return blocks.some((b) => new Date(b.starts_at) < nightEnd && new Date(b.ends_at) > nightStart);
}
// room is 1-based; start/end are day indexes (end exclusive); invoice links group bookings;
// bookingId is the Supabase booking row this bar represents
export interface GridBar {
  room: number; start: number; end: number; kind: BarKind; label: string;
  invoice?: string; amount?: number; method?: string; bookingId?: number;
  roomPaid?: number;
  extrasTotal?: number; extrasBalance?: number;
}
// kind tells the desk how to dispatch the alert action (offsets in id alone
// collide once booking/room serials grow past 10k)
export interface AlertItem {
  id: number; tag: string; tone: 'bad' | 'warn' | 'good'; text: string; action: string;
  location?: string; status?: string; roomId?: number; bookingId?: number;
  kind?: 'balance' | 'hold' | 'checkout' | 'checkin' | 'conference' | 'conference-bill';
}

export interface BookingDraft {
  location: string;
  guestName: string;
  phone: string;
  rooms: string[]; // one booking per room is created, all sharing this draft's invoice
  nights: number;
  arrival: string; // date (YYYY-MM-DD)
  arrivalTime?: string; // optional (HH:MM) — for odd-hours arrivals
  amount: string;
  method: string;
  reference: string;
  invoice: string;
}

export interface Kpi { label: string; value: string; note: string; columns?: { label: string; value: string; sub?: string }[] }
export interface RevenuePoint { day: string; amount: number; today?: boolean }

export interface BookingRecord {
  guest: string;
  phone: string;
  room: string;
  location: string;
  checkIn: string;
  nights: number;
  amount: number;
  method: string;
  invoice: string;
  status: string;
  // 'booking' = a room stay; 'charge' = a bill attached to a room;
  // 'payment' = a walk-in payment with no booking
  kind?: 'booking' | 'charge' | 'payment';
  bookingId?: number;
  description?: string;
  // For 'charge' rows — which area the bill belongs to
  category?: string;
  // For 'booking' rows — list price (rate × nights × rooms) minus paid, when > 0
  discount?: number;
}

// ---------------------------------------------------------------------------
// Room billing — folio charges, menu items, services (activities + events)
// ---------------------------------------------------------------------------

export type ChargeCategory = 'restaurant' | 'bar' | 'activity' | 'event';

export interface MenuItem {
  id: number;
  name: string;
  section: 'restaurant' | 'bar';
  price: number;
  active: boolean;
}

export interface Service {
  id: number;
  name: string;
  category: 'activity' | 'event';
  price: number;
  active: boolean;
}

export interface BillLine {
  name: string;
  qty: number;
  price: number;
  kind: ChargeCategory | 'custom';
}

export interface Charge {
  id: number;
  bookingId: number;
  category: ChargeCategory;
  description: string;
  amount: number;
  items: BillLine[] | null;
  addedBy?: string;
  createdAt: string;
  voided: boolean;
  voidReason?: string;
}

export interface InHouseGuest {
  bookingId: number;
  invoice: string;
  guest: string;
  room: string;
  roomId: number;
  location: string;
  balance: number; // extras owing (charges − extra payments)
  extrasTotal?: number;
  lastSettlementAmount?: number;
  lastSettlementMethod?: string;
  lastSettlementAt?: string;
  lastSettledBy?: string;
}

export interface ServiceInvoice {
  invoice: string;
  title: string;
  category: 'activity' | 'event' | 'restaurant' | 'bar' | 'sale';
  client: string;
  room?: string;
  issuedAt: string;
  items: { name: string; qty: number; price: number }[];
  notes?: string;
  total: number;
  method: string;
  status: 'Paid' | 'Charged to room';
}

export interface BookingFolio {
  bookingId: number;
  guest: string;
  phone: string;
  invoice: string;
  status: string;
  room: string;
  location: string;
  checkIn: string;
  nights: number;
  accommodation: number; // kind 'room' payments
  discount?: number;     // list price (rate × nights × rooms) minus accommodation, when > 0
  extrasPaid: number;    // kind 'extra' payments (settlements)
  charges: Charge[];
  chargesTotal: number;  // non-voided
  grandTotal: number;    // accommodation + chargesTotal
  outstanding: number;   // chargesTotal − extrasPaid
}

export interface LogEvent {
  time: string;
  text: string;
  tone: 'in' | 'out' | 'money' | 'info';
  who?: string;
}

import { useEffect, useRef, useState } from 'react';
import type { BookingDraft } from '../lib/staffTypes';
import { roomBlockState, type VacancyData } from '../lib/data';

interface Props {
  locations: { name: string; rooms: { name: string; rate?: number }[] }[];
  initialLocation?: string;
  initialRoom?: string;
  initialDate?: string;
  onSave: (draft: BookingDraft) => void;
  onHold: (draft: BookingDraft) => void;
  onSaveAndCheckIn?: (draft: BookingDraft) => void;
  busy?: boolean;
  vacancy?: VacancyData | null;
}

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-2.5 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';
const LABEL = 'flex flex-col gap-1 text-[13px] text-bark-muted';

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Checkout is always 10:00 AM on the last morning, whatever time the guest arrives.
function checkoutOf(arrival: string, nights: number): string {
  if (!arrival || nights < 1) return '';
  const d = new Date(arrival);
  d.setDate(d.getDate() + nights);
  d.setHours(10, 0, 0, 0);
  return d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function NewBookingForm({ locations, initialLocation, initialRoom, initialDate, onSave, onHold, onSaveAndCheckIn, busy, vacancy }: Props) {
  const [mode, setMode] = useState<'single' | 'multiple'>('single');
  const [d, setD] = useState<BookingDraft>({
    location: initialLocation ?? locations[0]?.name ?? '',
    guestName: '', phone: '', rooms: initialRoom ? [initialRoom] : [], nights: 1,
    arrival: initialDate ?? '', arrivalTime: '', amount: '', method: 'Mobile money', reference: '', invoice: '',
  });
  const set = <K extends keyof BookingDraft>(k: K, v: BookingDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  const locationRooms = locations.find((l) => l.name === d.location)?.rooms ?? [];

  // Expected total = each selected room's nightly rate × nights. The amount
  // field auto-fills with it; a hand-typed figure is treated as the charged
  // (net) amount and the gap shows as the discount given.
  const expectedTotal = d.rooms.reduce(
    (sum, name) => sum + (locationRooms.find((r) => r.name === name)?.rate ?? 0) * d.nights,
    0,
  );
  const expectedRef = useRef(0);
  useEffect(() => {
    setD((p) => {
      const n = Number(p.amount);
      if (p.amount.trim() === '' || n === expectedRef.current) {
        return { ...p, amount: expectedTotal > 0 ? String(expectedTotal) : p.amount };
      }
      return p;
    });
    expectedRef.current = expectedTotal;
  }, [expectedTotal]);
  const chargedNum = Number(d.amount);
  const discount = expectedTotal > 0 && Number.isFinite(chargedNum) ? expectedTotal - chargedNum : 0;

  // Locations load async — pick the first one (or the prefilled room's) once they arrive
  useEffect(() => {
    if (!d.location && locations.length > 0) {
      setD((p) => ({ ...p, location: initialLocation ?? locations[0].name }));
    }
  }, [locations, d.location, initialLocation]);

  const toggleRoom = (name: string) =>
    set('rooms', d.rooms.includes(name) ? d.rooms.filter((r) => r !== name) : [...d.rooms, name]);

  const checkout = checkoutOf(d.arrival, d.nights);

  // Per-room status FOR THE SELECTED DATES: a room booked tonight is still
  // selectable for next week — availability is date-scoped, not global
  const roomStatus = (roomName: string): 'free' | 'booked' | 'hold' | 'maintenance' | 'unavailable' => {
    const room = vacancy?.rooms.find((r) => r.locationName === d.location && r.number === roomName);
    if (!room) return 'free';
    if (!d.arrival || !vacancy) return room.state !== 'ready' ? room.state as 'hold' | 'maintenance' | 'unavailable' : 'free';
    const arrival = new Date(d.arrival + 'T' + (d.arrivalTime || '14:00'));
    const checkoutDate = new Date(d.arrival + 'T00:00:00');
    checkoutDate.setDate(checkoutDate.getDate() + d.nights);
    checkoutDate.setHours(10, 0, 0, 0);
    // A dated block only bars the overlapping window; a non-ready room with
    // live block rows is bookable again once its window passes
    const blocked = roomBlockState(vacancy.blocks, room.id, arrival, checkoutDate);
    if (blocked) return blocked;
    if (room.state !== 'ready' && !vacancy.blocks.some((b) => b.room_id === room.id)) {
      return room.state as 'hold' | 'maintenance' | 'unavailable';
    }
    const conflict = vacancy.stays.some(
      (s) => s.room_id === room.id && new Date(s.starts_at) < checkoutDate && new Date(s.ends_at) > arrival,
    );
    return conflict ? 'booked' : 'free';
  };

  const todayStr = localISO(new Date());
  // A typed/pasted past date (or stale ?date= param) must never be bookable
  const pastArrival = d.arrival !== '' && d.arrival < todayStr;
  const canHold = d.guestName.trim() !== '' && d.arrival !== '' && !pastArrival && d.nights >= 1 && d.rooms.length > 0;
  const canSave = canHold && d.phone.trim() !== '' && Number(d.amount) > 0;
  const [saved, setSaved] = useState(false);

  const reset = () => {
    setD((p) => ({
      ...p,
      guestName: '', phone: '', rooms: [], nights: 1,
      arrival: '', arrivalTime: '', amount: '', reference: '', invoice: '',
    }));
  };

  return (
    <form
      className="grid w-full grid-cols-1 gap-x-4 gap-y-2.5 rounded-2xl border border-sand-line bg-sand-card p-5 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) {
          onSave(d);
          reset();
          setSaved(true);
          setTimeout(() => setSaved(false), 2500);
        }
      }}
    >
      <h3 className="col-span-full font-sans text-xl font-semibold">New booking</h3>
      {saved && (
        <p className="col-span-full rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">
          Booking saved — ready for the next one
        </p>
      )}

      <label className={`${LABEL} sm:col-span-2`}>Location
        <select
          className={FIELD}
          value={d.location}
          onChange={(e) => {
            set('location', e.target.value);
            set('rooms', []);
          }}
        >
          {locations.map((l) => (
            <option key={l.name} value={l.name}>{l.name}</option>
          ))}
        </select>
      </label>

      <label className={LABEL}>Guest name
        <input className={FIELD} value={d.guestName} onChange={(e) => set('guestName', e.target.value)} />
      </label>
      <label className={LABEL}>Phone / WhatsApp
        <input className={FIELD} inputMode="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} />
      </label>

      <div className={`${LABEL} sm:col-span-2`}>
        <div className="flex items-center justify-between gap-2">
          <span>
            {mode === 'single' ? 'Room' : 'Rooms'}
            {mode === 'multiple' && <span className="font-normal"> — tap to select, one booking per room</span>}
          </span>
          <div className="flex rounded-xl bg-bark-soft p-0.5">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                mode === 'single' ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
              }`}
            >
              Single
            </button>
            <button
              type="button"
              onClick={() => setMode('multiple')}
              className={`min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                mode === 'multiple' ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
              }`}
            >
              Multiple
            </button>
          </div>
        </div>
        {mode === 'single' ? (
          <select
            className={FIELD}
            value={d.rooms[0] ?? ''}
            onChange={(e) => set('rooms', e.target.value ? [e.target.value] : [])}
          >
            <option value="" disabled>Select a room</option>
            {locationRooms.map((r) => {
              const st = roomStatus(r.name);
              const blocked = st !== 'free' && !d.rooms.includes(r.name);
              return (
                <option key={r.name} value={r.name} disabled={blocked}>
                  {r.name}{st !== 'free' ? ` — ${st === 'booked' ? 'booked for those dates' : st}` : ''}
                  {r.rate ? ` · K${r.rate.toLocaleString()}/night` : ''}
                </option>
              );
            })}
          </select>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {locationRooms.map((r) => {
              const st = roomStatus(r.name);
              const on = d.rooms.includes(r.name);
              const blocked = st !== 'free' && !on;
              return (
                <button
                  key={r.name}
                  type="button"
                  disabled={blocked}
                  onClick={() => toggleRoom(r.name)}
                  className={`min-h-9 rounded-full px-3 text-xs font-semibold transition-colors ${
                    on
                      ? 'bg-bark-deep text-sand-card'
                      : blocked
                      ? 'cursor-not-allowed bg-bark-off text-bark-offink line-through'
                      : 'border border-bark-field bg-sand-card text-bark hover:bg-bark-soft'
                  }`}
                >
                  {r.name}{st !== 'free' ? ` · ${st}` : ''}
                  {r.rate ? ` · K${r.rate.toLocaleString()}` : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <label className={LABEL}>Nights
        <input className={FIELD} type="number" min={1} value={d.nights} onChange={(e) => set('nights', Number(e.target.value))} />
      </label>
      <label className={LABEL}>
        <span className="flex items-center justify-between">
          Arrival date
          <span className="flex gap-1">
            <button
              type="button"
              onClick={() => set('arrival', localISO(new Date()))}
              className="rounded-full bg-bark-soft px-2 py-0.5 text-[10px] font-semibold text-bark hover:bg-bark-off"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => set('arrival', localISO(new Date(Date.now() + 86_400_000)))}
              className="rounded-full bg-bark-soft px-2 py-0.5 text-[10px] font-semibold text-bark hover:bg-bark-off"
            >
              Tomorrow
            </button>
          </span>
        </span>
        <input className={FIELD} type="date" min={todayStr} value={d.arrival} onChange={(e) => set('arrival', e.target.value)} />
        {pastArrival && <span className="text-[11px] font-semibold text-red-600">Arrival date can't be in the past</span>}
      </label>

      <div className={LABEL}>Check-out
        <div className="flex min-h-10 items-center rounded-xl bg-bark-soft px-2.5 text-sm font-semibold text-bark">
          {checkout || '10:00 AM on the last morning'}
        </div>
      </div>

      <div className={LABEL}>Amount (K) — expected
        <div className="flex min-h-10 items-center rounded-xl bg-bark-soft px-2.5 text-sm font-semibold text-bark">
          {expectedTotal > 0 ? `K${expectedTotal.toLocaleString()}` : '—'}
        </div>
      </div>
      <label className={LABEL}>Amount charged (K)
        <input className={FIELD} inputMode="decimal" value={d.amount} onChange={(e) => set('amount', e.target.value)} />
      </label>
      <label className={LABEL}>Method
        <select className={FIELD} value={d.method} onChange={(e) => set('method', e.target.value)}>
          <option>Mobile money</option><option>Cash</option><option>Bank transfer</option>
        </select>
      </label>

      <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {discount > 0 && (
          <span className="font-semibold text-green-600">Discount given −K{discount.toLocaleString()}</span>
        )}
        {discount < 0 && expectedTotal > 0 && (
          <span className="font-semibold text-brick-ink">Charged K{Math.abs(discount).toLocaleString()} above the room rate</span>
        )}
        {discount === 0 && expectedTotal > 0 && chargedNum > 0 && (
          <span className="text-bark-muted">Full price — no discount</span>
        )}
      </div>

      <label className={LABEL}>Invoice number
        <input className={FIELD} value={d.invoice} onChange={(e) => set('invoice', e.target.value)} />
      </label>

      <div className="col-span-full flex flex-wrap gap-2.5">
        <button
          type="submit"
          disabled={!canSave || busy}
          className="min-h-11 flex-1 rounded-xl bg-bark-deep px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-bark-off disabled:text-bark-offink"
        >
          Save booking{d.rooms.length > 1 ? `s (${d.rooms.length} rooms)` : ''}
        </button>
        {d.arrival === localISO(new Date()) && (
          <button
            type="button"
            disabled={!canSave || busy}
            onClick={() => {
              if (onSaveAndCheckIn) {
                onSaveAndCheckIn(d);
                reset();
                setSaved(true);
                setTimeout(() => setSaved(false), 2500);
              }
            }}
            className="min-h-11 flex-1 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-bark-off disabled:text-bark-offink"
          >
            Book & check in{d.rooms.length > 1 ? ` (${d.rooms.length} rooms)` : ''}
          </button>
        )}
        <button
          type="button"
          disabled={!canHold || busy}
          onClick={() => onHold(d)}
          className="min-h-11 flex-1 rounded-xl bg-bark-soft px-3.5 text-sm font-semibold text-bark disabled:cursor-not-allowed disabled:bg-bark-off disabled:text-bark-offink"
        >
          Hold room{d.rooms.length > 1 ? 's' : ''} for 3 hours
        </button>
      </div>
    </form>
  );
}

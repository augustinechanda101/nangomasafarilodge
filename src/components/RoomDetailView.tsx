import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchBookingFolio, recordExtraPayment, voidCharge } from '../lib/data';
import type { BarKind, BookingFolio, GridBar, GridRoom } from '../lib/staffTypes';
import BillBuilder from './BillBuilder';

const SPINNER = <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />;

const CHIP: Record<BarKind, string> = {
  checkedIn: 'bg-yellow-400 text-black',
  awaiting: 'bg-green-500 text-white',
  hold: 'bg-gray-500 text-white',
  overdue: 'bg-red-600 text-white',
  inspect: 'bg-red-600 text-white',
};

const STATUS: Record<BarKind, string> = {
  checkedIn: 'Checked in (in house)',
  awaiting: 'Awaiting check-in',
  hold: 'Hold',
  overdue: 'Checkout due',
  inspect: 'Needs inspection',
};

const STATE_CHIP: Record<string, string> = {
  Available: 'bg-green-100 text-green-800',
  hold: 'bg-gray-500 text-white',
  maintenance: 'bg-blue-600 text-white',
  unavailable: 'bg-orange-500 text-white',
};

const STATE_LABEL: Record<string, string> = {
  Available: 'Available',
  hold: 'On hold — awaiting payment',
  maintenance: 'Maintenance',
  unavailable: 'Unavailable',
};

const SETTLE_METHODS = ['Mobile money', 'Cash', 'Bank transfer'];
const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

// The in-house guest's folio: every bill charged to the room, what's owed,
// and the desk actions (add bill / settle / void).
function FolioSection({ bookingId, roomLabel, onChanged }: { bookingId: number; roomLabel: string; onChanged: () => void }) {
  const [folio, setFolio] = useState<BookingFolio | null>(null);
  const [billOpen, setBillOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState(SETTLE_METHODS[0]);
  const [voidId, setVoidId] = useState<number | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchBookingFolio(bookingId).then(setFolio).catch((e) => setError(e.message ?? 'Failed to load bill'));
  }, [bookingId]);

  useEffect(() => { load(); }, [load]);

  const settle = async () => {
    const amount = Number(settleAmount);
    if (!amount || amount <= 0 || !folio) return;
    setBusy('settle');
    const err = await recordExtraPayment({
      bookingId, roomLabel, guest: folio.guest, amount, method: settleMethod,
    });
    setBusy(null);
    if (err) {
      setError(err);
      return;
    }
    setSettleOpen(false);
    setSettleAmount('');
    load();
    onChanged();
  };

  const doVoid = async (id: number, desc: string) => {
    setBusy(`void-${id}`);
    const err = await voidCharge(id, voidReason.trim(), `${desc} — ${roomLabel}`, bookingId);
    setBusy(null);
    setVoidId(null);
    setVoidReason('');
    if (err) {
      setError(err);
      return;
    }
    load();
    onChanged();
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-bark-muted">Guest bill</span>
        {folio && folio.outstanding > 0 && (
          <span className="rounded-full bg-brick-chip px-2.5 py-1 text-xs font-semibold text-brick-ink">
            owes K{folio.outstanding.toLocaleString()}
          </span>
        )}
      </div>

      {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

      {!folio ? (
        <div className="flex items-center justify-center py-4">
          <span className="inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
        </div>
      ) : (
        <>
          {folio.charges.length === 0 ? (
            <p className="text-sm text-bark-muted">No bills yet</p>
          ) : (
            <div className="flex flex-col rounded-xl border border-sand-line">
              {folio.charges.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-start justify-between gap-2 border-t border-sand-line px-3 py-2 text-sm first:border-t-0 ${c.voided ? 'opacity-50 line-through' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate">{c.description}</span>
                    <span className="text-[11px] text-bark-muted">
                      {new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      {c.addedBy ? ` · by ${c.addedBy}` : ''}
                      {c.voided && c.voidReason ? ` · voided (${c.voidReason})` : ''}
                    </span>
                  </div>
                  <span className="font-semibold">K{c.amount.toLocaleString()}</span>
                  {!c.voided && (
                    voidId === c.id ? (
                      <span className="flex items-center gap-1">
                        <input
                          className="min-h-8 w-28 rounded-lg border border-bark-field bg-sand-card px-2 text-xs text-bark"
                          placeholder="Reason…"
                          value={voidReason}
                          onChange={(e) => setVoidReason(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => doVoid(c.id, c.description)}
                          disabled={busy !== null}
                          className="min-h-8 rounded-lg bg-brick-ink px-2 text-xs font-semibold text-sand-card"
                        >
                          {busy === `void-${c.id}` ? SPINNER : 'Void'}
                        </button>
                        <button type="button" onClick={() => setVoidId(null)} className="min-h-8 rounded-lg bg-bark-soft px-2 text-xs font-semibold text-bark">✕</button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setVoidId(c.id)}
                        className="min-h-8 rounded-lg bg-bark-soft px-2.5 text-xs font-semibold text-bark hover:bg-bark-off"
                      >
                        Void
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setBillOpen(true)}
              className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-bark-deep px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90"
            >
              Add bill
            </button>
            <button
              type="button"
              onClick={() => { setSettleOpen(!settleOpen); setSettleAmount(folio.outstanding > 0 ? String(folio.outstanding) : ''); }}
              disabled={folio.outstanding <= 0}
              className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              Settle K{folio.outstanding.toLocaleString()}
            </button>
          </div>

          {settleOpen && folio.outstanding > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-sand-line p-3">
              <span className="text-xs font-semibold text-bark-muted">Record payment toward extras</span>
              <div className="flex items-center gap-2">
                <input
                  className={`${FIELD} w-28`}
                  inputMode="numeric"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                />
                <select className={`${FIELD} flex-1`} value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)}>
                  {SETTLE_METHODS.map((m) => <option key={m}>{m}</option>)}
                </select>
                <button
                  type="button"
                  onClick={settle}
                  disabled={busy !== null || !settleAmount || Number(settleAmount) <= 0 || Number(settleAmount) > folio.outstanding}
                  className="flex min-h-10 items-center gap-1 rounded-xl bg-ochre px-3 text-sm font-semibold text-sand-card disabled:opacity-50"
                >
                  {busy === 'settle' ? SPINNER : null}
                  Save
                </button>
              </div>
              {Number(settleAmount) > folio.outstanding && (
                <p className="text-xs font-semibold text-brick-ink">
                  More than the K{folio.outstanding.toLocaleString()} owed — reduce the amount
                </p>
              )}
            </div>
          )}
        </>
      )}

      {billOpen && folio && (
        <BillBuilder
          bookingId={bookingId}
          roomLabel={roomLabel}
          guest={folio.guest}
          onDone={() => { load(); onChanged(); }}
          onClose={() => setBillOpen(false)}
        />
      )}
    </div>
  );
}

interface Props {
  roomName: string;
  roomNumber: number;
  room?: GridRoom;
  bars: GridBar[];
  dayLabels: string[];
  // Explicit folio booking — used when the checked-in bar isn't in `bars`
  // (e.g. a balance alert opened a room outside the location filter)
  folioBookingId?: number;
  // Returns an error message on failure (e.g. block overlaps a booking) —
  // the modal stays open and shows it
  onSetState?: (state: string, until?: string) => void | Promise<string | null | void>;
  canBook?: boolean;
  canBill?: boolean;
  // Viewing a past date: records only — hide live state + booking actions
  pastDay?: boolean;
  onBillingChanged?: () => void;
  onClose: () => void;
}

export default function RoomDetailView({
  roomName, roomNumber, room, bars, dayLabels, folioBookingId,
  onSetState, canBook, canBill, pastDay, onBillingChanged, onClose,
}: Props) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const roomBars = bars.filter((b) => b.room === roomNumber);
  const state = room?.state ?? 'Available';
  const canAct = !!onSetState && !!room?.id;
  const isOff = state !== 'Available';

  // Timed states: pick a state first, then how long it lasts — an indefinite
  // flag would block the room for every future date
  const [pendingState, setPendingState] = useState<'hold' | 'maintenance' | 'unavailable' | null>(null);
  const [until, setUntil] = useState('');
  const [stateError, setStateError] = useState<string | null>(null);

  const toLocalInput = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const tomorrowTen = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return d;
  };
  const DURATIONS: { label: string; at: () => Date }[] = [
    { label: '3 hours', at: () => new Date(Date.now() + 3 * 3_600_000) },
    { label: 'Tomorrow 10:00', at: tomorrowTen },
    { label: '3 days', at: () => new Date(Date.now() + 3 * 86_400_000) },
    { label: '1 week', at: () => new Date(Date.now() + 7 * 86_400_000) },
  ];
  const STATE_NAME: Record<string, string> = {
    hold: 'Hold', maintenance: 'Maintenance', unavailable: 'Unavailable',
  };

  const pickState = (next: 'hold' | 'maintenance' | 'unavailable') => {
    setPendingState(next);
    setUntil(toLocalInput(next === 'hold' ? DURATIONS[0].at() : DURATIONS[1].at()));
  };

  const applyState = async (next: string, untilIso?: string) => {
    setBusy(next);
    setStateError(null);
    const err = await onSetState?.(next, untilIso);
    setBusy(null);
    if (typeof err === 'string' && err) setStateError(err);
  };

  const confirmPending = () => {
    if (!pendingState || !until) return;
    const endsAt = new Date(until);
    if (Number.isNaN(endsAt.getTime()) || endsAt <= new Date()) return;
    const next = pendingState;
    setPendingState(null);
    void applyState(next, endsAt.toISOString());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 overflow-auto rounded-2xl bg-sand-card p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-sans text-2xl font-semibold">{roomName}</h3>
            {pastDay ? (
              <span className="mt-1 inline-block rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500">
                Past day — records only
              </span>
            ) : (
              <span className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${STATE_CHIP[state] ?? 'bg-bark-soft text-bark'}`}>
                {STATE_LABEL[state] ?? state}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="min-h-10 rounded-xl bg-bark-soft px-4 text-sm font-semibold text-bark hover:bg-bark-off"
          >
            Close
          </button>
        </div>

        <dl className="flex flex-col gap-2 text-sm">
          {room?.type && (
            <div className="flex justify-between gap-3">
              <dt className="text-bark-muted">Type</dt>
              <dd className="font-semibold">{room.type}</dd>
            </div>
          )}
          {room?.rate && (
            <div className="flex justify-between gap-3">
              <dt className="text-bark-muted">Rate</dt>
              <dd className="font-semibold">K{room.rate.toLocaleString()}/night</dd>
            </div>
          )}
          {room?.location && (
            <div className="flex justify-between gap-3">
              <dt className="text-bark-muted">Location</dt>
              <dd>{room.location}</dd>
            </div>
          )}
        </dl>

        {/* Room state actions */}
        {canAct && !pastDay && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-bark-muted">Room state</span>
            {stateError && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{stateError}</p>
            )}
            {isOff ? (
              <button
                type="button"
                onClick={() => applyState('ready')}
                disabled={busy !== null}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-green-500 px-3.5 text-sm font-semibold text-white hover:bg-green-600 disabled:opacity-70"
              >
                {busy === 'ready' ? SPINNER : null}
                Mark Available
              </button>
            ) : pendingState ? (
              <div className="flex flex-col gap-2 rounded-xl border border-bark-field p-3">
                <span className="text-sm font-semibold">{STATE_NAME[pendingState]} until</span>
                <div className="flex flex-wrap gap-1.5">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setUntil(toLocalInput(d.at()))}
                      className="rounded-full bg-bark-soft px-3 py-1.5 text-xs font-semibold text-bark hover:bg-bark-off"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <input
                  type="datetime-local"
                  value={until}
                  min={toLocalInput(new Date())}
                  onChange={(e) => setUntil(e.target.value)}
                  className={FIELD}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={confirmPending}
                    disabled={busy !== null || !until}
                    className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-white hover:bg-ochre-deep disabled:opacity-70"
                  >
                    {busy === pendingState ? SPINNER : null}
                    Apply {STATE_NAME[pendingState]}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingState(null)}
                    disabled={busy !== null}
                    className="min-h-11 rounded-xl bg-bark-soft px-4 text-sm font-semibold text-bark hover:bg-bark-off disabled:opacity-70"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => pickState('hold')}
                  disabled={busy !== null}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-gray-500 px-3.5 text-sm font-semibold text-white hover:bg-gray-600 disabled:opacity-70"
                >
                  {busy === 'hold' ? SPINNER : null}
                  Hold
                </button>
                <button
                  type="button"
                  onClick={() => pickState('maintenance')}
                  disabled={busy !== null}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-70"
                >
                  {busy === 'maintenance' ? SPINNER : null}
                  Maintenance
                </button>
                <button
                  type="button"
                  onClick={() => pickState('unavailable')}
                  disabled={busy !== null}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-500 px-3.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-70"
                >
                  {busy === 'unavailable' ? SPINNER : null}
                  Unavailable
                </button>
              </div>
            )}
          </div>
        )}

        {/* Book this room now */}
        {canBook && !pastDay && room?.state === 'Available' && (
          <button
            type="button"
            onClick={() =>
              navigate(
                `/reception/booking?room=${encodeURIComponent(roomName)}&location=${encodeURIComponent(room?.location ?? '')}`,
              )
            }
            className="min-h-11 rounded-xl bg-bark-deep px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90"
          >
            Book Now
          </button>
        )}

        {/* In-house guest folio — bills charged to this room */}
        {canBill && (folioBookingId ?? roomBars.find((b) => b.kind === 'checkedIn')?.bookingId) !== undefined && (
          <FolioSection
            bookingId={(folioBookingId ?? roomBars.find((b) => b.kind === 'checkedIn')!.bookingId)!}
            roomLabel={roomName}
            onChanged={() => onBillingChanged?.()}
          />
        )}

        {/* Bookings in the visible window */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-bark-muted">Bookings</span>
          {roomBars.length === 0 ? (
            <p className="text-sm text-bark-muted">No bookings in this period</p>
          ) : (
            roomBars.map((b) => {
              const [name, ...rest] = b.label.split('·');
              const detail = rest.join('·').trim();
              const stayLabel = `${dayLabels[b.start] ?? ''} → ${dayLabels[Math.max(0, b.end - 1)] ?? ''}`;
              return (
                <div key={`${b.room}-${b.start}`} className={`rounded-lg px-3 py-2 text-xs ${CHIP[b.kind]}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{name.trim()}</span>
                    <span className="text-[10px] opacity-80">{STATUS[b.kind]}</span>
                  </div>
                  <span className="block opacity-80">{stayLabel}</span>
                  {detail && <span className="block text-[10px] opacity-80">{detail}</span>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

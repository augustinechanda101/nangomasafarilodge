import { useCallback, useEffect, useState } from 'react';
import { fetchBookingFolio, recordExtraPayment } from '../lib/data';
import type { BookingFolio } from '../lib/staffTypes';

const CATEGORY_LABEL: Record<string, string> = {
  restaurant: 'Restaurant',
  bar: 'Bar',
  activity: 'Activity',
  event: 'Event',
};

const PAYMENT_METHODS = ['Cash', 'Card', 'Mobile money', 'Bank transfer'];

interface Props {
  bookingId: number;
  onClose: () => void;
  onCheckout?: (bookingId: number, guest: string, room: string) => void;
  canSettle?: boolean;
  onChanged?: () => void;
}

// Click a record row → the guest's full folio:
// accommodation + every extra bill = grand total, with what's still owed.
export default function RecordDetailModal({
  bookingId, onClose, onCheckout, canSettle = false, onChanged,
}: Props) {
  const [folio, setFolio] = useState<BookingFolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState(PAYMENT_METHODS[0]);
  const [settling, setSettling] = useState(false);

  const load = useCallback(() => {
    fetchBookingFolio(bookingId)
      .then(setFolio)
      .catch((e) => setError(e.message ?? 'Failed to load record'));
  }, [bookingId]);

  useEffect(() => { load(); }, [load]);

  const settle = async () => {
    if (!folio) return;
    const amount = Number(settleAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > folio.outstanding) {
      setError(`Enter an amount from K0.01 to K${folio.outstanding.toLocaleString()}.`);
      return;
    }

    setError(null);
    setSettling(true);
    const result = await recordExtraPayment({
      bookingId,
      roomLabel: folio.room,
      guest: folio.guest,
      amount,
      method: settleMethod,
    });
    setSettling(false);
    if (result) {
      setError(result);
      return;
    }
    setSettleOpen(false);
    setSettleAmount('');
    load();
    onChanged?.();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 overflow-auto rounded-2xl border border-sand-line bg-sand-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {error && !folio ? (
          <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>
        ) : !folio ? (
          <div className="flex items-center justify-center py-12">
            <span className="inline-block h-8 w-8 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-sans text-xl font-semibold">{folio.guest}</h3>
                <p className="text-sm text-bark-muted">
                  {folio.room} · {folio.location} · {folio.status}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-10 w-10 rounded-xl bg-bark-soft text-bark hover:bg-bark-off"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <dl className="flex flex-col gap-1.5 rounded-xl bg-bark-soft p-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-bark-muted">Check-in</dt>
                <dd>{folio.checkIn}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-bark-muted">Nights</dt>
                <dd>{folio.nights}</dd>
              </div>
              {folio.phone && (
                <div className="flex justify-between gap-3">
                  <dt className="text-bark-muted">Phone</dt>
                  <dd>{folio.phone}</dd>
                </div>
              )}
              {folio.invoice && (
                <div className="flex justify-between gap-3">
                  <dt className="text-bark-muted">Invoice</dt>
                  <dd>{folio.invoice}</dd>
                </div>
              )}
            </dl>
            {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

            {/* The bill */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-bark-muted">Bill</span>

              <div className="flex items-center justify-between rounded-xl border border-sand-line px-3 py-2 text-sm">
                <span>Accommodation · {folio.nights} night{folio.nights === 1 ? '' : 's'}</span>
                <span className="font-semibold">K{folio.accommodation.toLocaleString()}</span>
              </div>

              {(folio.discount ?? 0) > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-sm">
                  <span>Discount given</span>
                  <span className="font-semibold text-green-600">−K{folio.discount!.toLocaleString()}</span>
                </div>
              )}

              {folio.charges.length > 0 && (
                <div className="flex flex-col rounded-xl border border-sand-line">
                  <div className="bg-bark-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-bark">
                    Extras
                  </div>
                  {folio.charges.map((c) => (
                    <div
                      key={c.id}
                      className={`flex items-start justify-between gap-3 border-t border-sand-line px-3 py-2 text-sm ${
                        c.voided ? 'opacity-50 line-through' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block">{c.description}</span>
                        <span className="text-[11px] text-bark-muted">
                          {new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          {' · '}
                          {new Date(c.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                          {' · '}
                          {CATEGORY_LABEL[c.category] ?? c.category}
                          {c.addedBy ? ` · by ${c.addedBy}` : ''}
                          {c.voided && c.voidReason ? ` · voided (${c.voidReason})` : ''}
                        </span>
                      </div>
                      <span className="font-semibold">K{c.amount.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-sand-line px-3 py-2 text-sm">
                    <span className="text-bark-muted">Extras subtotal</span>
                    <span className="font-semibold">K{folio.chargesTotal.toLocaleString()}</span>
                  </div>
                </div>
              )}

              {/* Grand total: accommodation + extras */}
              <div className="flex items-center justify-between rounded-xl bg-bark-deep px-3 py-2.5 text-sand-card">
                <span className="text-sm font-semibold">Total — accommodation + extras</span>
                <span className="font-display text-lg font-bold">K{folio.grandTotal.toLocaleString()}</span>
              </div>

              {folio.outstanding > 0 ? (
                <div className="flex items-center justify-between rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">
                  <span>Still owed in extras</span>
                  <span>K{folio.outstanding.toLocaleString()}</span>
                </div>
              ) : folio.extrasPaid > 0 ? (
                <div className="flex items-center justify-between rounded-xl bg-savanna px-3 py-2 text-sm font-semibold text-sand-card">
                  <span>Extras settled</span>
                  <span>K{folio.extrasPaid.toLocaleString()}</span>
                </div>
              ) : null}

              {canSettle && folio.outstanding > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSettleOpen((open) => !open);
                      setSettleAmount(String(folio.outstanding));
                      setError(null);
                    }}
                    disabled={settling}
                    className="min-h-11 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-60"
                  >
                    Record extras payment · K{folio.outstanding.toLocaleString()} due
                  </button>
                  {settleOpen && (
                    <div className="flex flex-col gap-2 rounded-xl border border-sand-line p-3">
                      <label className="text-xs font-semibold text-bark-muted" htmlFor="folio-settle-amount">
                        Amount received
                      </label>
                      <input
                        id="folio-settle-amount"
                        type="number"
                        min="0.01"
                        max={folio.outstanding}
                        step="0.01"
                        value={settleAmount}
                        onChange={(event) => setSettleAmount(event.target.value)}
                        className="min-h-10 rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark"
                      />
                      <label className="text-xs font-semibold text-bark-muted" htmlFor="folio-settle-method">
                        Payment method
                      </label>
                      <select
                        id="folio-settle-method"
                        value={settleMethod}
                        onChange={(event) => setSettleMethod(event.target.value)}
                        className="min-h-10 rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark"
                      >
                        {PAYMENT_METHODS.map((method) => <option key={method}>{method}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={settle}
                        disabled={settling}
                        className="min-h-11 rounded-xl bg-savanna-chip px-3.5 text-sm font-semibold text-savanna-ink hover:brightness-95 disabled:opacity-60"
                      >
                        {settling ? 'Recording payment…' : 'Confirm payment received'}
                      </button>
                    </div>
                  )}
                </>
              )}

              {onCheckout && folio.status === 'In house' && (
                <button
                  type="button"
                  onClick={() => onCheckout(bookingId, folio.guest, folio.room)}
                  className="min-h-11 rounded-xl bg-brick-ink px-3.5 text-sm font-semibold text-sand-card hover:brightness-110"
                >
                  Check out
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

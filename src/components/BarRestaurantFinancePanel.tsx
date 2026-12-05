import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchBarRestaurantFinance, type BarRestaurantFinanceEntry } from '../lib/data';
import { supabase } from '../lib/supabase';

const FIELD =
  'min-h-10 rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

function lusakaToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function BarRestaurantFinancePanel() {
  const today = lusakaToday();
  const [from, setFrom] = useState(firstOfMonth(today));
  const [to, setTo] = useState(today);
  const [entries, setEntries] = useState<BarRestaurantFinanceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!from || !to || from > to) {
      setError('Choose a valid date range.');
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    fetchBarRestaurantFinance(from, to)
      .then(setEntries)
      .catch((reason) => setError(reason.message ?? 'Could not load Bar & Restaurant figures'))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onActivity = () => load();
    window.addEventListener('nangoma-activity-changed', onActivity);
    const channel = supabase
      .channel('bar-restaurant-finance')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'charges' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, load)
      .subscribe();
    return () => {
      window.removeEventListener('nangoma-activity-changed', onActivity);
      supabase.removeChannel(channel);
    };
  }, [load]);

  const activeEntries = useMemo(() => entries.filter((entry) => !entry.voided), [entries]);
  const walkInTotal = activeEntries
    .filter((entry) => entry.source === 'Walk-in sale')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const roomFolioTotal = activeEntries
    .filter((entry) => entry.source === 'Room folio')
    .reduce((sum, entry) => sum + entry.amount, 0);
  const billedTotal = walkInTotal + roomFolioTotal;
  const methods = ['Cash', 'Mobile money', 'Bank transfer'].map((method) => ({
    method,
    amount: activeEntries
      .filter((entry) => entry.source === 'Walk-in sale' && entry.method === method)
      .reduce((sum, entry) => sum + entry.amount, 0),
  })).filter((item) => item.amount > 0);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl bg-bark-deep p-5 text-sand-card sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ochre">Financial desk</p>
            <h2 className="mt-1 font-display text-2xl font-bold sm:text-3xl">Bar & Restaurant figures</h2>
            <p className="mt-1 text-sm text-sand-card/70">Walk-in receipts and room-folio sales, without double-counting settlements.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
            <label className="flex flex-col gap-1 text-xs font-semibold text-sand-card/70">
              From
              <input className={`${FIELD} text-bark`} type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-sand-card/70">
              To
              <input className={`${FIELD} text-bark`} type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
            </label>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="col-span-2 min-h-10 rounded-xl bg-ochre px-4 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-60 sm:col-span-1"
            >
              {loading ? 'Refreshing…' : 'Refresh figures'}
            </button>
          </div>
        </div>
      </section>

      {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'Total sales billed', value: billedTotal },
          { label: 'Walk-in receipts', value: walkInTotal },
          { label: 'Room-folio sales', value: roomFolioTotal },
          { label: 'Transactions', value: activeEntries.length, money: false },
        ].map((stat) => (
          <article key={stat.label} className="rounded-2xl border border-sand-line bg-sand-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-bark-muted">{stat.label}</p>
            <p className="mt-2 font-display text-2xl font-bold">
              {stat.money === false ? stat.value : `K${Number(stat.value).toLocaleString()}`}
            </p>
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ochre-ink">Sales data</p>
            <h3 className="font-display text-xl font-bold">Transaction ledger</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {methods.map((item) => (
              <span key={item.method} className="rounded-full bg-bark-soft px-3 py-1.5 text-xs font-semibold text-bark">
                {item.method} · K{item.amount.toLocaleString()}
              </span>
            ))}
          </div>
        </div>

        <div className="flex max-h-[620px] flex-col gap-2 overflow-y-auto">
          {loading ? (
            <p className="rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">Loading financial data…</p>
          ) : entries.length === 0 ? (
            <p className="rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">No Bar & Restaurant sales in this date range.</p>
          ) : (
            entries.map((entry) => (
              <article
                key={entry.id}
                className={`rounded-xl border border-sand-line px-3 py-3 ${entry.voided ? 'opacity-55' : ''}`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-bark-soft px-2.5 py-1 text-[11px] font-semibold text-bark">
                        {entry.source}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">
                        {entry.category === 'mixed' ? 'Bar + Restaurant' : entry.category}
                      </span>
                      {entry.voided && <span className="text-[11px] font-bold uppercase text-brick-ink">Voided</span>}
                    </div>
                    <p className="mt-2 break-words text-sm font-semibold">{entry.description}</p>
                    <p className="mt-1 text-xs text-bark-muted">
                      {formatDateTime(entry.at)} · {entry.guest} · {entry.room} · {entry.method}
                    </p>
                    {entry.invoice && <p className="mt-1 text-[11px] text-bark-muted">Invoice {entry.invoice}</p>}
                  </div>
                  <span className="shrink-0 font-display text-lg font-bold">K{entry.amount.toLocaleString()}</span>
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

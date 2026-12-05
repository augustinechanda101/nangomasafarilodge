import { useEffect, useState } from 'react';
import { fetchActivitySales } from '../lib/data';
import type { ActivitySale } from '../lib/data';

const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
const dayLabel = () =>
  new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lusaka', weekday: 'short', day: 'numeric', month: 'short' });
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' });
const kwacha = (n: number) => (n < 0 ? `−K${Math.abs(n).toLocaleString()}` : `K${n.toLocaleString()}`);

// Activities desk landing view: every activity sale recorded today —
// walk-in payments and in-house room charges — newest first. Refreshes on
// the desk's activity ping so a new sale appears without a reload.
export default function ActivitySalesList({ onNewSale }: { onNewSale: () => void }) {
  const [sales, setSales] = useState<ActivitySale[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchActivitySales(todayISO())
        .then((rows) => {
          if (!alive) return;
          setSales(rows);
          setError(null);
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : 'Failed to load sales');
        });
    load();
    window.addEventListener('nangoma-activity-changed', load);
    return () => {
      alive = false;
      window.removeEventListener('nangoma-activity-changed', load);
    };
  }, []);

  const live = (sales ?? []).filter((s) => !s.voided);
  const total = live.reduce((sum, s) => sum + s.amount, 0);

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-bark-muted">
          Sold today — {dayLabel()}
        </h3>
        <button
          type="button"
          onClick={onNewSale}
          className="min-h-9 rounded-lg bg-ochre px-3.5 text-xs font-semibold text-sand-card hover:bg-primary/90"
        >
          + New sale
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>
      )}

      {!sales ? (
        <div className="flex items-center justify-center py-6">
          <span className="inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
        </div>
      ) : sales.length === 0 ? (
        <p className="py-3 text-sm text-bark-muted">No activity sales yet today — tap + New sale to record one.</p>
      ) : (
        <div className="flex flex-col divide-y divide-sand-line rounded-xl border border-sand-line">
          {sales.map((s) => (
            <div key={s.id} className={`flex items-start gap-3 px-3 py-2.5 ${s.voided ? 'opacity-60' : ''}`}>
              <span className="w-11 shrink-0 pt-0.5 text-xs font-semibold text-bark-muted">{clock(s.at)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {s.client}
                  {s.room !== 'Counter' && s.room !== 'Room folio' && (
                    <span className="font-normal text-bark-muted"> · {s.room}</span>
                  )}
                  {s.source === 'Walk-in sale' && s.invoice && (
                    <span className="ml-1 font-normal text-bark-muted">{s.invoice}</span>
                  )}
                </p>
                <p className="truncate text-xs text-bark-muted">{s.description}</p>
                <p className="text-[11px] text-bark-muted">
                  {s.source === 'Walk-in sale' ? s.method : 'Charged to room folio'}
                  {s.voided ? ' · voided' : ''}
                </p>
              </div>
              <span className={`shrink-0 pt-0.5 text-sm font-semibold ${s.voided ? 'line-through' : ''}`}>
                {kwacha(s.amount)}
              </span>
            </div>
          ))}
        </div>
      )}

      {live.length > 0 && (
        <div className="flex items-center justify-between border-t border-sand-line pt-2 text-sm">
          <span className="font-semibold text-bark-muted">
            Total{live.length !== sales?.length ? ` (${live.length} of ${sales?.length})` : ''}
          </span>
          <span className="font-semibold">{kwacha(total)}</span>
        </div>
      )}
    </section>
  );
}

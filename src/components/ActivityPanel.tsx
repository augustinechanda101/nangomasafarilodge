import { useEffect, useState } from 'react';
import { fetchActivityRange, type ActivityEntry } from '../lib/data';

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

type Period = 'today' | 'week' | 'custom';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Last 7 days' },
  { id: 'custom', label: 'Custom' },
];

// Desk activities with period tabs (Today / Last 7 days / Custom).
// Scrolls within itself; the expand button opens it near-fullscreen.
// When `fixedDate` is given the period tabs disappear and the panel shows
// only that single day — used by the Day Report tab, where multi-day range
// analysis belongs to Finance instead.
export default function ActivityPanel({ fixedDate }: { fixedDate?: string }) {
  const [period, setPeriod] = useState<Period>('today');
  const [customFrom, setCustomFrom] = useState(localISO(new Date(Date.now() - 6 * 86_400_000)));
  const [customTo, setCustomTo] = useState(localISO(new Date()));
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [sortLatest, setSortLatest] = useState(true);

  const today = localISO(new Date());
  const weekStart = localISO(new Date(Date.now() - 6 * 86_400_000));
  const customValid = customFrom !== '' && customTo !== '' && customFrom <= customTo;

  const from = fixedDate ?? (period === 'today' ? today : period === 'week' ? weekStart : customValid ? customFrom : '');
  const to = fixedDate ?? (period === 'today' ? today : period === 'week' ? today : customValid ? customTo : '');

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    fetchActivityRange(from, to, 'reception')
      .then((e) => { if (!cancelled) setEntries(e); })
      .catch(() => { if (!cancelled) setEntries([]); });
    return () => { cancelled = true; };
  }, [from, to]);

  // Live: refresh silently after any desk action + every 30s (no spinner flash)
  useEffect(() => {
    const refresh = () => {
      if (!from || !to) return;
      fetchActivityRange(from, to, 'reception').then(setEntries).catch(() => {});
    };
    window.addEventListener('nangoma-activity-changed', refresh);
    const iv = setInterval(refresh, 30_000);
    return () => {
      window.removeEventListener('nangoma-activity-changed', refresh);
      clearInterval(iv);
    };
  }, [from, to]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    // Lock the page behind the overlay so only the panel scrolls
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const periodLabel =
    fixedDate !== undefined
      ? fixedDate === today ? 'today' : fixedDate
      : period === 'custom'
        ? customValid ? `${customFrom} – ${customTo}` : 'custom (pick dates)'
        : PERIODS.find((p) => p.id === period)!.label.toLowerCase();

  const periodControls = (
    <div className="flex w-fit flex-wrap items-center gap-2 rounded-xl bg-bark-soft p-0.5">
      {PERIODS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => setPeriod(p.id)}
          className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
            period === p.id ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
          }`}
        >
          {p.label}
        </button>
      ))}
      {period === 'custom' && (
        <span className="flex items-center gap-2 px-2 text-sm text-bark">
          <input
            type="date"
            value={customFrom}
            max={today}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="min-h-9 rounded-lg border border-bark-field bg-sand-card px-2 text-sm"
            aria-label="From date"
          />
          →
          <input
            type="date"
            value={customTo}
            max={today}
            onChange={(e) => setCustomTo(e.target.value)}
            className="min-h-9 rounded-lg border border-bark-field bg-sand-card px-2 text-sm"
            aria-label="To date"
          />
        </span>
      )}
    </div>
  );

  const sorted = entries === null ? null : sortLatest ? [...entries].reverse() : entries;

  const sortControls = (
    <div className="flex w-fit items-center gap-2 rounded-xl bg-bark-soft p-0.5">
      <button
        type="button"
        onClick={() => setSortLatest(true)}
        className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors ${
          sortLatest ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
        }`}
      >
        Latest first
      </button>
      <button
        type="button"
        onClick={() => setSortLatest(false)}
        className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors ${
          !sortLatest ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
        }`}
      >
        Earliest first
      </button>
    </div>
  );

  const list = (tall: boolean) => (
    <div className={`overflow-y-auto overscroll-contain ${tall ? 'mt-4 flex-1' : 'mt-3 min-h-0 flex-1'}`}>
      {sorted === null ? (
        <div className="flex justify-center py-8">
          <span className="inline-block h-7 w-7 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
        </div>
      ) : sorted.length === 0 ? (
        <p className="py-3 text-sm text-bark-muted">No activity in this period</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-sand-card">
            <tr className="text-[11px] uppercase tracking-wide text-bark-muted">
              <th className="w-28 py-1.5 pr-3 font-semibold">When</th>
              <th className="py-1.5 pr-3 font-semibold">Activity</th>
              <th className="py-1.5 text-right font-semibold">By</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((e) => {
              const m = e.text.match(/ — by (.+)$/);
              const text = m ? e.text.replace(/ — by .+$/, '') : e.text;
              const who = e.who ?? m?.[1];
              return (
                <tr key={e.id} className="border-t border-sand-line">
                  <td className="whitespace-nowrap py-2.5 pr-3 align-baseline text-[13px] font-semibold text-bark-muted">
                    {e.date === today ? 'Today' : e.date.slice(5)} {e.time}
                  </td>
                  <td className="py-2.5 pr-3 align-baseline">{text}</td>
                  <td className="py-2.5 align-baseline text-right">
                    {who && (
                      <span className="rounded-full bg-ochre-chip px-2.5 py-0.5 text-[11px] font-semibold text-ochre-ink">
                        by {who}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <>
      <section className="flex h-[19rem] flex-col rounded-2xl border border-sand-line bg-sand-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">Activity — {periodLabel}</h3>
          <div className="flex items-center gap-2">
            {!fixedDate && periodControls}
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Expand"
              className="flex min-h-9 w-9 items-center justify-center rounded-lg bg-bark-soft text-bark hover:bg-sand-line"
            >
              ⤢
            </button>
          </div>
        </div>
        {list(false)}
      </section>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4"
          onClick={() => setExpanded(false)}
        >
          <div
            className="flex h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-sand-line bg-sand-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">Activity — {periodLabel}</h3>
              <div className="flex flex-wrap items-center gap-2">
                {!fixedDate && periodControls}
                {sortControls}
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Close"
                  className="flex min-h-9 w-9 items-center justify-center rounded-lg bg-bark-soft text-bark hover:bg-sand-line"
                >
                  ✕
                </button>
              </div>
            </div>
            {list(true)}
          </div>
        </div>
      )}
    </>
  );
}

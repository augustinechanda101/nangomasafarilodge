import { useEffect, useMemo, useState } from 'react';
import {
  fetchConferences, fetchDayReport,
  type AreaReport, type ConferenceEvent, type DayReport, type DayReportArea,
} from '../lib/data';

function fmtLong(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-[8rem] flex-1 flex-col gap-0.5 rounded-xl bg-bark-soft px-3 py-2.5">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-bark">{label}</span>
      <span className="font-display text-xl font-semibold text-bark">{value}</span>
      {sub && <span className="truncate text-[11px] text-bark">{sub}</span>}
    </div>
  );
}

export function AreaCard({ label, area, total, showLines = true }: {
  label: string; area?: DayReportArea; total?: number; showLines?: boolean;
}) {
  const sum = total ?? area?.total ?? 0;
  const isTotal = total !== undefined;
  return (
    <div className={`flex flex-col gap-1 rounded-xl px-3 py-2.5 ${isTotal ? 'bg-ochre-chip' : 'bg-bark-soft'}`}>
      <span className={`text-[10px] font-semibold uppercase tracking-wide ${isTotal ? 'text-ochre-ink' : 'text-bark'}`}>
        {label}
      </span>
      <span className={`font-display text-xl font-semibold ${isTotal ? 'text-ochre-ink' : 'text-bark'}`}>
        K{sum.toLocaleString()}
      </span>
      {!isTotal && (
        <span className="text-[11px] text-bark">
          {area!.count} {area!.count === 1 ? 'sale' : 'sales'}
        </span>
      )}
      {showLines && area && area.lines.length > 0 && (
        <div className="mt-1 flex flex-col gap-px border-t border-sand-line/60 pt-1">
          {area.lines.map((l) => (
            <span key={l.name} className="flex items-baseline justify-between gap-2 text-[11px] text-bark">
              <span className="truncate">{l.qty > 1 ? `${l.qty}× ` : ''}{l.name}</span>
              <span className="shrink-0 font-semibold">K{l.amount.toLocaleString()}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// The money-by-area cards: Accommodation / Activities / Events + TOTAL,
// then the independent bar & restaurant till. Shared by the Day Report
// panel and the Finance tab's per-period figures. `showBarTill` hides the
// independent till where only reception money is wanted.
export function AreasBlock({ areas, showBarTill = true, showLines = true, showTotal = true }: {
  areas: AreaReport; showBarTill?: boolean; showLines?: boolean; showTotal?: boolean;
}) {
  return (
    <>
      <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${showTotal ? '' : 'sm:grid-cols-3'}`}>
        <AreaCard label="Accommodation" area={areas.accommodation} showLines={showLines} />
        <AreaCard label="Activities" area={areas.activities} showLines={showLines} />
        <AreaCard label="Events & Conf." area={areas.events} showLines={showLines} />
        {showTotal && <AreaCard label="Total" total={areas.receptionTotal} />}
      </div>
      {showBarTill && (
      <div className="flex flex-col gap-1 rounded-xl border border-sand-line px-3 py-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-bark">
          Bar & Restaurant — independent till
        </span>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="font-display text-xl font-semibold text-bark">
            K{areas.barRestaurant.total.toLocaleString()}
          </span>
          <span className="text-[11px] text-bark">
            {areas.barRestaurant.count} {areas.barRestaurant.count === 1 ? 'bill' : 'bills'} · not in reception total
          </span>
        </div>
        {areas.barRestaurant.lines.length > 0 && (
          <div className="mt-1 flex flex-col gap-px border-t border-sand-line/60 pt-1">
            {areas.barRestaurant.lines.map((l) => (
              <span key={l.name} className="flex items-baseline justify-between gap-2 text-[11px] text-bark">
                <span className="truncate">{l.qty > 1 ? `${l.qty}× ` : ''}{l.name}</span>
                <span className="shrink-0 font-semibold">K{l.amount.toLocaleString()}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      )}
    </>
  );
}

// One money-by-area card in the Finance-tab style: fixed-height, scrollable
// line table. Conference lines open the event's detail page on the desk.
function MoneyCard({ label, area, col, isEvents, confForLine, onOpen }: {
  label: string;
  area: DayReportArea;
  col: string;
  isEvents?: boolean;
  confForLine?: (name: string) => ConferenceEvent | null;
  onOpen?: (conf: ConferenceEvent) => void;
}) {
  // Events box shows conferences only — other event sales fold into "Other"
  const rows = useMemo(() => {
    if (!isEvents || !confForLine) return area.lines.map((line) => ({ line, conf: null as ConferenceEvent | null }));
    return area.lines
      .map((line) => ({ line, conf: confForLine(line.name) }))
      .filter((r) => r.conf !== null);
  }, [area, isEvents, confForLine]);
  const otherAmt = isEvents && confForLine
    ? area.total - rows.reduce((a, r) => a + r.line.amount, 0)
    : 0;

  return (
    <div className="flex h-56 flex-col gap-1 rounded-xl border border-sand-line px-3 py-2.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-bark">{label}</span>
        <span className="text-sm font-semibold text-bark">K{area.total.toLocaleString()}</span>
      </span>
      <span className="text-[11px] text-bark-muted">{area.count} {area.count === 1 ? 'sale' : 'sales'}</span>
      {area.lines.length === 0 ? (
        <span className="text-sm text-bark">No sales</span>
      ) : (
        <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-sand-line/60 pt-1">
          <table className="w-full text-left text-sm text-bark">
            <thead className="sticky top-0 bg-sand-card">
              <tr className="text-bark-muted">
                <th className="py-1 pr-2 font-semibold">{col}</th>
                <th className="py-1 pr-2 text-right font-semibold">Qty</th>
                <th className="py-1 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ line, conf }, i) => {
                const shown = conf
                  ? conf.name === 'Conference' ? conf.venue || 'Conference' : conf.name
                  : line.name.replace(/^Conference - /, '');
                const open = () => conf && onOpen?.(conf);
                return (
                  <tr
                    key={`${line.name}-${i}`}
                    onClick={open}
                    onKeyDown={(e) => {
                      if (conf && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        open();
                      }
                    }}
                    tabIndex={conf ? 0 : undefined}
                    role={conf ? 'button' : undefined}
                    className={`border-t border-sand-line/60 ${
                      conf ? 'cursor-pointer hover:bg-ochre-chip/50 focus:bg-ochre-chip/50 focus:outline-none' : ''
                    }`}
                  >
                    <td className="py-1 pr-2">
                      {shown}
                      {conf && <span className="ml-1 text-bark-muted">›</span>}
                    </td>
                    <td className="py-1 pr-2 text-right">{line.qty > 0 ? line.qty : '—'}</td>
                    <td className="py-1 text-right font-semibold">K{line.amount.toLocaleString()}</td>
                  </tr>
                );
              })}
              {isEvents && Math.abs(otherAmt) > 0.5 && (
                <tr className="border-t border-sand-line/60">
                  <td className="py-1 pr-2 text-bark-muted">Other event sales</td>
                  <td className="py-1 pr-2 text-right">—</td>
                  <td className="py-1 text-right font-semibold">K{otherAmt.toLocaleString()}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// End-of-day report for reception: occupancy, guest flow, and money for the
// date chosen by the parent (the Day Report tab owns navigation). Future dates
// are allowed (they show expected figures). Refreshes silently on desk
// activity + every 30s.
export default function DayReportPanel({ date, onOpenConference }: {
  date: string;
  onOpenConference?: (conf: ConferenceEvent) => void;
}) {
  const [report, setReport] = useState<DayReport | null>(null);
  const [conferences, setConferences] = useState<ConferenceEvent[]>([]);

  useEffect(() => {
    let cancelled = false;
    setReport(null);
    fetchDayReport(date)
      .then((r) => { if (!cancelled) setReport(r); })
      .catch(() => { if (!cancelled) setReport(null); });
    return () => { cancelled = true; };
  }, [date]);

  useEffect(() => {
    const refresh = () => fetchDayReport(date).then(setReport).catch(() => {});
    window.addEventListener('nangoma-activity-changed', refresh);
    const iv = setInterval(refresh, 30_000);
    return () => {
      window.removeEventListener('nangoma-activity-changed', refresh);
      clearInterval(iv);
    };
  }, [date]);

  // Conferences power the Events card's click-through — same label matching
  // the Finance tab uses ("Conference - <name> at <venue> · <d Mon>")
  useEffect(() => {
    const load = () =>
      fetchConferences('2000-01-01', '2100-01-01').then(setConferences).catch(() => {});
    load();
    window.addEventListener('nangoma-activity-changed', load);
    return () => window.removeEventListener('nangoma-activity-changed', load);
  }, []);

  const conferencePrefixes = useMemo(() => {
    const rows: { prefix: string; conf: ConferenceEvent }[] = [];
    for (const c of conferences) {
      const dateLabel = new Date(c.eventDate + 'T00:00:00')
        .toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      const stems = [
        `${c.name} at ${c.venue} · ${dateLabel}`,
        `${c.name} at ${c.venue}`,
        `${c.venue} · ${dateLabel}`,
        c.venue,
      ];
      for (const s of stems) rows.push({ prefix: `Conference - ${s}`, conf: c });
    }
    rows.sort((a, b) => b.prefix.length - a.prefix.length);
    return rows;
  }, [conferences]);

  const confForLine = (lineName: string): ConferenceEvent | null => {
    const hit = conferencePrefixes.find(
      (p) => lineName === p.prefix || lineName.startsWith(p.prefix + ','),
    );
    return hit ? hit.conf : null;
  };

  const locSub = report?.soldByLoc.map((s) => `${s.loc} ${s.sold}/${s.total}`).join(' · ');
  const dayLabel = new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase();
  const isPastDate = date < new Date().toLocaleDateString('en-CA');
  const arrivalsSub = report && report.arrivalsPending > 0
    ? `${report.arrivalsPending} ${isPastDate ? 'no-show' : 'pending'}`
    : 'all arrived';
  const departuresSub = report
    ? [
        report.departuresLate > 0 ? `${report.departuresLate} late` : '',
        report.departuresPending > 0 ? `${report.departuresPending} ${isPastDate ? 'not out' : 'pending'}` : '',
      ].filter(Boolean).join(' · ') || 'all departed'
    : undefined;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">Day Report — {fmtLong(date)}</h3>
        {report && (
          <span className="flex min-h-10 items-center gap-2 rounded-xl bg-bark-deep px-4 text-sm font-semibold text-sand-card">
            Reception total · K{report.receptionTotal.toLocaleString()}
          </span>
        )}
      </div>

      {report === null ? (
        <div className="flex justify-center py-8">
          <span className="inline-block h-7 w-7 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Stat
              label="Rooms sold"
              value={`${report.roomsSold} / ${report.roomsTotal}`}
              sub={locSub}
            />
            <Stat
              label="Arrivals"
              value={`${report.arrivalsCheckedIn} / ${report.arrivalsExpected}`}
              sub={arrivalsSub}
            />
            <Stat
              label="Departures"
              value={`${report.departuresDone} / ${report.departuresDue}`}
              sub={departuresSub}
            />
          </div>

          {/* Money by area — same layout as the Finance tab: summary chips,
              then fixed-height cards with a line table per area */}
          <div className="flex flex-col gap-3">
            <h4 className="text-sm font-semibold text-bark">Money by area — {dayLabel}</h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <MoneyCard label="Accommodation" area={report.accommodation} col="Location" />
              <MoneyCard label="Activities" area={report.activities} col="Activity" />
              <MoneyCard
                label="Events & Conf."
                area={report.events}
                col="Conference"
                isEvents
                confForLine={confForLine}
                onOpen={onOpenConference}
              />
              {/* Reception total + how it was paid */}
              <div className="flex h-56 flex-col gap-1 rounded-xl border border-sand-line px-3 py-2.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-bark">Reception total</span>
                  <span className="text-sm font-semibold text-bark">K{report.receptionTotal.toLocaleString()}</span>
                </span>
                {report.byMethod.length === 0 ? (
                  <span className="text-sm text-bark">No payments recorded</span>
                ) : (
                  <div className="mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-sand-line/60 pt-1">
                    <table className="w-full text-left text-sm text-bark">
                      <tbody>
                        {report.byMethod.map((m) => (
                          <tr key={m.method} className="border-t border-sand-line/60">
                            <td className="py-1 pr-2">
                              {m.method}
                              <span className="ml-1 text-xs text-bark-muted">{m.count} {m.count === 1 ? 'payment' : 'payments'}</span>
                            </td>
                            <td className="py-1 text-right font-semibold">K{m.sum.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Bar & restaurant till is independent — shown but kept out of
                the reception total, same as the Finance tab treats it */}
            <div className="flex flex-col gap-2">
              <h4 className="text-sm font-semibold text-bark">
                Bar &amp; Restaurant <span className="font-normal text-bark-muted">— independent till, not in reception total</span>
              </h4>
              <MoneyCard label="Bar & Restaurant" area={report.barRestaurant} col="Item" />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

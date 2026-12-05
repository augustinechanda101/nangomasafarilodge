import { useCallback, useEffect, useMemo, useState } from 'react';
import FinanceCard from './FinanceCard';
import RecordsView from './RecordsView';
import RecordDetailModal from './RecordDetailModal';
import {
  fetchAreaReport,
  fetchConferences,
  fetchEventBillDetails,
  type AreaReport,
  type ConferenceEvent,
  type EventBillDetail,
} from '../lib/data';
import type { BookingRecord } from '../lib/staffTypes';

/* ------------------------------------------------------------------ */
/* Types + constants                                                   */
/* ------------------------------------------------------------------ */

type ConfDetail = ConferenceEvent & { dateHint?: string; lineName?: string; lineTotal?: number };
type Area = AreaReport['accommodation'];
type AreaLine = Area['lines'][number];
type Period = 'today' | 'week' | 'month' | 'lastmonth' | 'custom';
type Range = { from: string; to: string };

const MAX_CUSTOM_DAYS = 92;

const PERIODS: { id: Period; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Last 7 days' },
  { id: 'month', label: 'This month' },
  { id: 'lastmonth', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
];

/* ------------------------------------------------------------------ */
/* Date helpers                                                        */
/* ------------------------------------------------------------------ */

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function parseISO(s: string): Date {
  return new Date(s + 'T00:00:00');
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86_400_000) + 1;
}

// checkIn carries a time ("2026-11-14 19:12") — compare the DATE part only
const dayOf = (r: BookingRecord) => r.checkIn.slice(0, 10);

// One source of truth for the period's date range. Records, the area report,
// the event bills and the per-day table ALL use this, so they can't disagree.
function getRange(period: Period, today: string, customFrom: string, customTo: string): Range | null {
  const now = parseISO(today);
  switch (period) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: localISO(addDays(now, -6)), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastmonth': {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: localISO(first), to: localISO(last) };
    }
    case 'custom':
      if (!customFrom || !customTo || customFrom > customTo) return null;
      if (daysBetween(customFrom, customTo) > MAX_CUSTOM_DAYS) return null;
      return { from: customFrom, to: customTo };
  }
}

// "today" that stays correct if the page is left open past midnight
function useToday(): string {
  const [today, setToday] = useState(() => localISO(new Date()));
  useEffect(() => {
    const check = () => setToday((prev) => {
      const next = localISO(new Date());
      return next === prev ? prev : next;
    });
    const id = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

/* ------------------------------------------------------------------ */
/* Conference line parsing                                             */
/* ------------------------------------------------------------------ */

// Fallback for event lines whose conferences-table row is missing — parse the
// "Conference - <name> at <venue> · <d Mon>" label back into fields. Event
// bills that can't be itemized arrive as ONE line, so the conference head is
// cut at the next ", " item; the venue never contains " at ", so the last
// " at " split is safe.
function parseConferenceLine(name: string): ConfDetail | null {
  if (!name.startsWith('Conference - ')) return null;
  let body = name.slice('Conference - '.length);
  const comma = body.indexOf(', ');
  if (comma >= 0) body = body.slice(0, comma);
  body = body.trim();
  if (!body) return null;
  let dateHint: string | undefined;
  const sep = body.lastIndexOf(' · ');
  if (sep >= 0 && /^\d{1,2}\s+[A-Za-z]{3,4}$/.test(body.slice(sep + 3).trim())) {
    dateHint = body.slice(sep + 3).trim();
    body = body.slice(0, sep).trim();
  }
  const at = body.lastIndexOf(' at ');
  return {
    id: -1,
    name: at > 0 ? body.slice(0, at).trim() || 'Conference' : 'Conference',
    venue: at > 0 ? body.slice(at + 4).trim() : body,
    eventDate: '',
    dateHint,
  };
}

// Items riding on an event bill besides the conference itself — buffet, food,
// discounts. Walk-in bills keep them as ", "-joined text after the conference
// head; room charges carry a real items list.
function billItemTexts(bill: EventBillDetail): string[] {
  if (bill.items && bill.items.length > 0) {
    return bill.items
      .filter((i) => !i.name.startsWith('Conference - '))
      .map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name));
  }
  const body = bill.head.replace(/^Conference - /, '');
  const comma = body.indexOf(', ');
  const rest = comma >= 0 ? body.slice(comma + 2) : '';
  return rest.split(', ').map((s) => s.trim()).filter(Boolean);
}

const shortDate = (iso: string) =>
  parseISO(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const longDate = (iso: string) =>
  parseISO(iso).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

/* ------------------------------------------------------------------ */
/* Data hook — the three fetches in one place                          */
/* ------------------------------------------------------------------ */

function useFinanceData(range: Range | null) {
  const [areaReport, setAreaReport] = useState<AreaReport | null>(null);
  const [eventBills, setEventBills] = useState<EventBillDetail[]>([]);
  const [conferences, setConferences] = useState<ConferenceEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const from = range?.from ?? '';
  const to = range?.to ?? '';

  useEffect(() => {
    if (!from || !to) {
      setAreaReport(null);
      setEventBills([]);
      setError(false);
      setLoaded(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(false);
    // Previous data stays on screen while the new period loads (no layout jump)
    Promise.all([fetchAreaReport(from, to), fetchEventBillDetails(from, to)])
      .then(([report, bills]) => {
        if (cancelled) return;
        setAreaReport(report);
        setEventBills(bills);
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) { setLoading(false); setLoaded(true); } });
    return () => { cancelled = true; };
  }, [from, to, reloadKey]);

  // Conferences power the Events & Conf. box — small table, load all once,
  // refresh on desk activity.
  useEffect(() => {
    const load = () =>
      fetchConferences('2000-01-01', '2100-01-01').then(setConferences).catch(() => {});
    load();
    window.addEventListener('nangoma-activity-changed', load);
    return () => window.removeEventListener('nangoma-activity-changed', load);
  }, []);

  const retry = useCallback(() => setReloadKey((k) => k + 1), []);
  return { areaReport, eventBills, conferences, loading, loaded, error, retry };
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function PeriodTabs({
  period, setPeriod, customFrom, customTo, setCustomFrom, setCustomTo, today,
}: {
  period: Period;
  setPeriod: (p: Period) => void;
  customFrom: string;
  customTo: string;
  setCustomFrom: (v: string) => void;
  setCustomTo: (v: string) => void;
  today: string;
}) {
  // "to" can't go before "from", and can't make the range longer than the cap
  const maxTo = customFrom
    ? [today, localISO(addDays(parseISO(customFrom), MAX_CUSTOM_DAYS - 1))].sort()[0]
    : today;

  return (
    <div className="flex w-fit flex-wrap items-center gap-1 rounded-xl bg-bark-soft p-1">
      {PERIODS.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={period === p.id}
          onClick={() => setPeriod(p.id)}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold text-bark transition-colors ${
            period === p.id ? 'bg-sand-card shadow-sm' : 'hover:bg-sand-card/50'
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
            min={customFrom || undefined}
            max={maxTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="min-h-9 rounded-lg border border-bark-field bg-sand-card px-2 text-sm"
            aria-label="To date"
          />
        </span>
      )}
    </div>
  );
}

function AreaCard({
  label, area, col, isEvents, confForLine, onOpen,
}: {
  label: string;
  area: Area;
  col: string;
  isEvents: boolean;
  confForLine: (name: string) => ConfDetail | null;
  onOpen: (conf: ConfDetail, line: AreaLine) => void;
}) {
  // Events box shows conferences only — buffet/food/room/discount lines riding
  // on the same bill fold into one "Other" row so the box still adds up.
  const rows = useMemo(() => {
    const all = area.lines.map((line) => ({ line, conf: isEvents ? confForLine(line.name) : null }));
    return isEvents ? all.filter((r) => r.conf !== null) : all;
  }, [area, isEvents, confForLine]);

  const otherAmt = isEvents ? area.total - rows.reduce((a, r) => a + r.line.amount, 0) : 0;

  return (
    <div className="flex h-56 flex-col gap-1 rounded-xl border border-sand-line px-3 py-2.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-bark">{label}</span>
        <span className="text-sm font-semibold text-bark">K{area.total.toLocaleString()}</span>
      </span>
      <span className="text-[11px] text-bark-muted">{area.count} {area.count === 1 ? 'sale' : 'sales'}</span>
      {area.lines.length === 0 ? (
        <span className="text-sm text-bark">No sales</span>
      ) : rows.length === 0 && !isEvents ? null : (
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
                const open = () => conf && onOpen(conf, line);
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

function ConferenceModal({
  conf: c, bill, onClose,
}: {
  conf: ConfDetail;
  bill?: EventBillDetail;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const billItems = bill ? billItemTexts(bill) : [];
  const notes = bill?.notes ?? c.notes;
  const title = c.name === 'Conference' ? c.venue || 'Conference' : c.name;

  const fields: [string, string | undefined][] = [
    ['Venue', c.venue || undefined],
    ['Date', c.eventDate
      ? longDate(c.eventDate) + (c.endDate && c.endDate !== c.eventDate ? ` – ${longDate(c.endDate)}` : '')
      : c.dateHint],
    ['Client', c.clientName ?? bill?.guestName],
    ['Invoice', c.invoice ?? bill?.invoice],
    ['Method', bill?.method],
    ['Amount', c.amount !== undefined ? `K${c.amount.toLocaleString()}` : undefined],
    ['Billed', c.lineTotal !== undefined
      ? `K${c.lineTotal.toLocaleString()}`
      : bill ? `K${bill.amount.toLocaleString()}` : undefined],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Conference details: ${title}`}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-sand-line bg-sand-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Conference</p>
            <h3 className="font-display text-xl font-semibold text-bark">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            autoFocus
            className="flex min-h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bark-soft text-bark hover:bg-sand-line"
          >
            ✕
          </button>
        </div>
        <dl className="mt-4 flex flex-col gap-2 text-sm">
          {fields.map(([k, v]) =>
            v ? (
              <div key={k} className="flex items-baseline justify-between gap-3 border-t border-sand-line/60 pt-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">{k}</dt>
                <dd className="text-right font-semibold text-bark">{v}</dd>
              </div>
            ) : null,
          )}
          {billItems.length > 0 && (
            <div className="border-t border-sand-line/60 pt-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Also on this bill</dt>
              <dd className="mt-1 flex flex-col gap-0.5 text-bark">
                {billItems.map((item, i) => <span key={i}>{item}</span>)}
              </dd>
            </div>
          )}
          {notes && (
            <div className="border-t border-sand-line/60 pt-2">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Notes</dt>
              <dd className="mt-1 text-bark">{notes}</dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

// The full finance report: period tabs, figures, payments, per-day ledger.
// Used by the Reception Finance page and the GM Finance tab.
export default function FinanceView({ records }: { records: BookingRecord[] }) {
  const today = useToday();
  const [period, setPeriod] = useState<Period>('today');
  const [customFrom, setCustomFrom] = useState(() => localISO(addDays(new Date(), -6)));
  const [customTo, setCustomTo] = useState(() => localISO(new Date()));
  const [daysOpen, setDaysOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [confDetail, setConfDetail] = useState<{ conf: ConfDetail; bill?: EventBillDetail } | null>(null);

  const range = useMemo(
    () => getRange(period, today, customFrom, customTo),
    [period, today, customFrom, customTo],
  );

  const customProblem =
    period === 'custom' && !range
      ? customFrom && customTo && customFrom <= customTo
        ? `Custom range is limited to ${MAX_CUSTOM_DAYS} days.`
        : 'Pick a valid from/to date.'
      : null;

  const periodLabel =
    period === 'custom'
      ? range ? `${range.from} – ${range.to}` : 'custom (pick dates)'
      : PERIODS.find((p) => p.id === period)!.label;

  const periodRecords = useMemo(
    () => range ? records.filter((r) => { const d = dayOf(r); return d >= range.from && d <= range.to; }) : [],
    [records, range],
  );

  const { areaReport, eventBills, conferences, loading, loaded, error, retry } = useFinanceData(range);

  const eventBillByHead = useMemo(() => {
    const map = new Map<string, EventBillDetail>();
    for (const b of eventBills) if (!map.has(b.head)) map.set(b.head, b);
    return map;
  }, [eventBills]);

  // Event lines start with "Conference - <name> at <venue> · <d Mon>" — but a
  // bill that can't be itemized keeps the WHOLE description as one line, so
  // the conference label is only a PREFIX ("… , 20× Buffet (per person)").
  // Rebuild every label variant each conference could produce, longest first,
  // and match a line when it equals the prefix or continues with ", ".
  const conferencePrefixes = useMemo(() => {
    const rows: { prefix: string; conf: ConferenceEvent }[] = [];
    for (const c of conferences) {
      const dateLabel = shortDate(c.eventDate);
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

  const confForLine = useCallback(
    (lineName: string): ConfDetail | null => {
      const hit = conferencePrefixes.find(
        (p) => lineName === p.prefix || lineName.startsWith(p.prefix + ','),
      );
      return hit ? { ...hit.conf } : parseConferenceLine(lineName);
    },
    [conferencePrefixes],
  );

  // Per-day ledger: group records once (O(records)), then walk the range.
  // Newest day first, so the collapsed view (first 5 rows) shows the latest days.
  const days = useMemo(() => {
    if (!range) return [];
    const byDay = new Map<string, BookingRecord[]>();
    for (const r of periodRecords) {
      const k = dayOf(r);
      const list = byDay.get(k);
      if (list) list.push(r); else byDay.set(k, [r]);
    }
    const out: { date: string; count: number; mobile: number; cash: number; bank: number; total: number }[] = [];
    const total = daysBetween(range.from, range.to);
    for (let i = 0; i < total; i++) {
      const date = localISO(addDays(parseISO(range.from), i));
      const rs = byDay.get(date) ?? [];
      const sum = (m?: string) =>
        rs.reduce((a, r) => (!m || r.method === m ? a + r.amount : a), 0);
      out.push({
        date,
        count: rs.length,
        mobile: sum('Mobile money'),
        cash: sum('Cash'),
        bank: sum('Bank transfer'),
        total: sum(),
      });
    }
    return out.reverse();
  }, [periodRecords, range]);

  const closeConf = useCallback(() => setConfDetail(null), []);

  // First paint waits for the report fetches so the page doesn't flash
  // half-empty cards; later period switches keep the old data on screen.
  // (Compact spinner — the page header/logo is already on screen.)
  if (!loaded)
    return (
      <div className="flex min-h-[20rem] items-center justify-center" aria-busy="true">
        <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-ochre border-t-transparent" />
      </div>
    );

  const areaCards: { label: string; area: Area; col: string; isEvents: boolean }[] = areaReport
    ? [
        { label: 'Accommodation', area: areaReport.accommodation, col: 'Location', isEvents: false },
        { label: 'Activities', area: areaReport.activities, col: 'Activity', isEvents: false },
        { label: 'Events & Conf.', area: areaReport.events, col: 'Conference', isEvents: true },
      ]
    : [];

  return (
    // Capped + centred so very wide screens don't stretch it edge to edge
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      {/* Period selector + the period's reception total on the same line */}
      <div className="flex flex-wrap items-center gap-3">
        <PeriodTabs
          period={period}
          setPeriod={setPeriod}
          customFrom={customFrom}
          customTo={customTo}
          setCustomFrom={setCustomFrom}
          setCustomTo={setCustomTo}
          today={today}
        />
        {areaReport && (
          <span className="ml-auto flex min-h-10 items-center gap-2 rounded-xl bg-bark-deep px-4 text-sm font-semibold text-sand-card">
            Total · K{areaReport.receptionTotal.toLocaleString()}
          </span>
        )}
      </div>

      {customProblem && (
        <p role="alert" className="text-sm text-bark">{customProblem}</p>
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-sand-line bg-sand-card px-4 py-2.5 text-sm text-bark">
          <span>Couldn't load the report for this period.</span>
          <button
            type="button"
            onClick={retry}
            className="min-h-9 rounded-lg bg-bark-soft px-3 font-semibold hover:bg-sand-line"
          >
            Retry
          </button>
        </div>
      )}

      {/* Money by area for the selected period — cards for the totals,
          then a full-width table with one row per line item */}
      {areaReport ? (
        <section
          aria-busy={loading}
          className={`flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4 transition-opacity ${
            loading ? 'opacity-60' : ''
          }`}
        >
          <h4 className="text-sm font-semibold text-bark">
            Money by area — {periodLabel.toLowerCase()}
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {areaCards.map((c) => (
              <AreaCard
                key={c.label}
                label={c.label}
                area={c.area}
                col={c.col}
                isEvents={c.isEvents}
                confForLine={confForLine}
                onOpen={(conf, line) =>
                  setConfDetail({
                    conf: { ...conf, lineName: line.name, lineTotal: line.amount },
                    bill: eventBillByHead.get(line.name),
                  })
                }
              />
            ))}
            {/* Financials rides along as the fourth card — the same
                front-desk total plus the payment-method breakdown */}
            <FinanceCard
              title={`Financials — ${periodLabel.toLowerCase()}`}
              total={areaReport.receptionTotal}
              payments={areaReport.receptionPayments}
              byMethod={areaReport.receptionByMethod}
            />
          </div>
        </section>
      ) : loading ? (
        <section className="h-72 animate-pulse rounded-2xl border border-sand-line bg-sand-card" aria-busy="true" />
      ) : null}

      {/* Per-day records for the period — collapsible */}
      <section className="flex min-h-[20rem] flex-col rounded-2xl border border-sand-line bg-sand-card p-4">
        <button
          type="button"
          aria-expanded={daysOpen}
          onClick={() => setDaysOpen(!daysOpen)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <h4 className="text-sm font-semibold text-bark">
            Each day's record — {periodLabel.toLowerCase()}
          </h4>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-lg bg-bark-soft text-bark transition-transform ${
              daysOpen ? 'rotate-180' : ''
            }`}
          >
            ▾
          </span>
        </button>
        <div className={`mt-3 flex-1 overflow-auto ${daysOpen ? 'max-h-[55vh]' : ''}`}>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-bark">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Payments</th>
                <th className="py-2 pr-3 font-semibold">Mobile money</th>
                <th className="py-2 pr-3 font-semibold">Cash</th>
                <th className="py-2 pr-3 font-semibold">Bank transfer</th>
                <th className="py-2 font-semibold">Total (K)</th>
              </tr>
            </thead>
            <tbody>
              {(daysOpen ? days : days.slice(0, 5)).map((d) => (
                <tr key={d.date} className={`border-t border-sand-line ${d.date === today ? 'bg-ochre-chip' : ''}`}>
                  <td className="py-2 pr-3 font-semibold">
                    {d.date}
                    {d.date === today && <span className="ml-2 text-[10px] text-ochre-ink">today</span>}
                  </td>
                  <td className="py-2 pr-3">{d.count}</td>
                  <td className="py-2 pr-3 text-bark">K{d.mobile.toLocaleString()}</td>
                  <td className="py-2 pr-3 text-bark">K{d.cash.toLocaleString()}</td>
                  <td className="py-2 pr-3 text-bark">K{d.bank.toLocaleString()}</td>
                  <td className="py-2 font-semibold">{d.total.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* The period's payments — full width below */}
      <section className="rounded-2xl border border-sand-line bg-sand-card p-4">
        <RecordsView
          records={periodRecords}
          previewCount={5}
          expanded={daysOpen}
          onSelect={(r) => r.bookingId !== undefined && setSelected(r.bookingId)}
        />
      </section>

      {selected !== null && (
        <RecordDetailModal bookingId={selected} onClose={() => setSelected(null)} />
      )}

      {confDetail && (
        <ConferenceModal conf={confDetail.conf} bill={confDetail.bill} onClose={closeConf} />
      )}
    </div>
  );
}

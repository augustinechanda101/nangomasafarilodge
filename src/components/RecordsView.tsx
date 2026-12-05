import { useMemo, useState } from 'react';
import type { BookingRecord } from '../lib/staffTypes';

const FIELD =
  'min-h-10 w-full max-w-xs rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

const STATUS_CHIP: Record<string, string> = {
  Completed: 'bg-bark-soft text-bark',
  'In house': 'bg-bark-deep text-sand-card',
  Booked: 'bg-ochre-chip text-ochre-ink',
  Paid: 'bg-savanna text-sand-card',
};

// Sale types shown as filter buttons. B&R folio charges count as B&R —
// they are restaurant/bar money, not front-desk takings.
type RecordType = 'rooms' | 'activities' | 'events' | 'fnb' | 'other';

const TYPE_ORDER: RecordType[] = ['rooms', 'activities', 'events', 'fnb', 'other'];

const TYPE_LABEL: Record<RecordType, string> = {
  rooms: 'Rooms',
  activities: 'Activities',
  events: 'Events',
  fnb: 'B&R',
  other: 'Other',
};

function recordType(r: BookingRecord): RecordType {
  const cat = (r.category ?? '').toLowerCase();
  if (cat === 'restaurant' || cat === 'bar' || cat === 'sale') return 'fnb';
  if (cat === 'activity') return 'activities';
  if (cat === 'event') return 'events';
  if (r.kind === 'booking') return 'rooms';

  const inv = (r.invoice ?? '').toUpperCase();
  if (/^(RST|BAR|FOOD|POS)-/.test(inv)) return 'fnb';
  if (inv.startsWith('ACT-')) return 'activities';
  if (inv.startsWith('EVT-')) return 'events';
  if (inv.startsWith('INV-')) return 'rooms';
  return 'other';
}

// Item names embedded in a sale description ("2× Paintball −K50, Bar · Beer · Notes: …")
function itemNames(desc?: string): string[] {
  return (desc ?? '')
    .split(' · Notes:')[0]
    .split(',')
    .map((s) => s.trim().replace(/^\d+×\s+/, '').replace(/\s*−K[\d,]+\s*$/, ''))
    .filter(Boolean);
}

interface Props {
  records: BookingRecord[];
  onSelect?: (record: BookingRecord) => void;
  // Optional collapsed preview: show at most N rows until `expanded` is true
  previewCount?: number;
  expanded?: boolean;
}

export default function RecordsView({ records, onSelect, previewCount, expanded }: Props) {
  const [q, setQ] = useState('');
  const [type, setType] = useState<RecordType | 'all'>('all');
  const [sub, setSub] = useState('all'); // the selected type's own filter
  const [sortAsc, setSortAsc] = useState(true); // oldest first by default
  // "All" renders one collapsible section per type — all start collapsed
  const [openSections, setOpenSections] = useState<Set<RecordType>>(new Set());

  const locations = useMemo(
    () => [...new Set(records.map((r) => r.location).filter(Boolean))],
    [records],
  );

  // Counts per type so empty buttons are obvious (e.g. F&B is stripped upstream on Finance)
  const typeCounts = useMemo(() => {
    const counts = {} as Record<RecordType, number>;
    for (const t of TYPE_ORDER) counts[t] = 0;
    for (const r of records) counts[recordType(r)]++;
    return counts;
  }, [records]);

  // Options for the selected type's dropdown: rooms filter by location,
  // the sales types filter by an item name parsed out of the description
  const subOptions = useMemo(() => {
    if (type === 'all') return [];
    if (type === 'rooms') return locations;
    const names = new Set<string>();
    for (const r of records) {
      if (recordType(r) === type) itemNames(r.description).forEach((n) => names.add(n));
    }
    return [...names].sort();
  }, [records, type, locations]);

  const chooseType = (t: RecordType | 'all') => {
    setType(t);
    setSub('all');
  };

  const toggleSection = (t: RecordType) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matchesSub = (r: BookingRecord) =>
      sub === 'all'
        ? true
        : type === 'rooms'
          ? r.location === sub
          : itemNames(r.description).includes(sub);
    return records
      .filter((r) => (type === 'all' ? true : recordType(r) === type))
      .filter(matchesSub)
      .filter((r) =>
        needle
          ? [r.guest, r.phone, r.room, r.invoice, r.method]
              .some((v) => v.toLowerCase().includes(needle))
          : true,
      )
      .sort((a, b) =>
        sortAsc
          ? a.checkIn.localeCompare(b.checkIn)
          : b.checkIn.localeCompare(a.checkIn),
      );
  }, [records, q, sub, type, sortAsc]);

  // Grouped sections for the "All" view — order follows TYPE_ORDER and empty
  // sections are dropped so the accordion never shows a dead header
  const sections = useMemo(
    () =>
      TYPE_ORDER.map((t) => ({ t, rows: filtered.filter((r) => recordType(r) === t) })).filter(
        (s) => s.rows.length > 0,
      ),
    [filtered],
  );

  // Collapsed preview trims the list so side-by-side panels stay even
  const capRows = (rows: BookingRecord[]) =>
    previewCount !== undefined && !expanded ? rows.slice(0, previewCount) : rows;
  const visible = capRows(filtered);

  // Rooms keep the full booking columns; sales types drop the stay fields
  // (phone/location/check-in/nights are always '—' on sales) but keep Room —
  // folio charges show which room they were billed to
  const recordsTable = (rows: BookingRecord[], isRooms: boolean) => (
    <table className={`w-full ${isRooms ? 'min-w-[900px]' : 'min-w-[640px]'} text-left text-sm`}>
      <thead>
        <tr className="text-xs uppercase tracking-wide text-bark">
          <th className="py-2 pr-3 font-semibold">Guest</th>
          {isRooms && <th className="py-2 pr-3 font-semibold">Phone</th>}
          <th className="py-2 pr-3 font-semibold">Room</th>
          {isRooms && <th className="py-2 pr-3 font-semibold">Location</th>}
          <th className="py-2 pr-3 font-semibold">{isRooms ? 'Check-in' : 'Date'}</th>
          {isRooms && <th className="py-2 pr-3 font-semibold">Nights</th>}
          <th className="py-2 pr-3 font-semibold">Amount (K)</th>
          <th className="py-2 pr-3 font-semibold">Method</th>
          <th className="py-2 pr-3 font-semibold">Invoice</th>
          <th className="py-2 font-semibold">Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={isRooms ? 10 : 7} className="py-6 text-center text-bark">
              {records.length === 0 ? 'No bookings yet' : 'No records match the filters'}
            </td>
          </tr>
        ) : (
          rows.map((r, i) => {
            const clickable = !!onSelect && r.bookingId !== undefined;
            return (
            <tr
              key={`${r.invoice}-${r.room}-${i}`}
              className={`border-t border-sand-line ${clickable ? 'cursor-pointer hover:bg-sand' : ''}`}
              onClick={() => clickable && onSelect?.(r)}
            >
              <td className="py-2 pr-3 font-semibold">
                {r.guest}
                {r.description && (
                  <span className="block text-xs font-normal text-bark">{r.description}</span>
                )}
              </td>
              {isRooms && <td className="py-2 pr-3 text-bark">{r.phone || '—'}</td>}
              <td className="py-2 pr-3">{r.room}</td>
              {isRooms && <td className="py-2 pr-3 text-bark">{r.location || '—'}</td>}
              <td className="py-2 pr-3">{r.checkIn}</td>
              {isRooms && <td className="py-2 pr-3">{r.nights}</td>}
              <td className="py-2 pr-3 font-semibold">
                {r.amount.toLocaleString()}
                {(r.discount ?? 0) > 0 && (
                  <span className="block text-xs font-semibold text-green-600">−K{r.discount!.toLocaleString()} off</span>
                )}
              </td>
              <td className="py-2 pr-3 text-bark">{r.method}</td>
              <td className="py-2 pr-3 text-bark">{r.invoice || '—'}</td>
              <td className="py-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CHIP[r.status] ?? ''}`}>
                  {r.status}
                </span>
                {r.kind === 'charge' && (
                  <span className="ml-1 rounded-full bg-ochre-chip px-2.5 py-1 text-xs font-semibold text-ochre-ink">Bill</span>
                )}
              </td>
            </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={FIELD}
          placeholder="Search name, phone or invoice…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />

        {/* Type filter */}
        <div className="flex rounded-xl bg-bark-soft p-0.5">
          <button
            type="button"
            onClick={() => chooseType('all')}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
              type === 'all' ? 'bg-sand-card text-bark shadow-sm' : 'text-bark hover:text-bark'
            }`}
          >
            All
          </button>
          {TYPE_ORDER.filter((t) => t !== 'other' || typeCounts.other > 0).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => chooseType(t)}
              className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
                type === t ? 'bg-sand-card text-bark shadow-sm' : 'text-bark hover:text-bark'
              }`}
            >
              {TYPE_LABEL[t]} · {typeCounts[t]}
            </button>
          ))}
        </div>

        {/* Per-type filter: rooms pick a location, sales types pick an item */}
        {type !== 'all' && subOptions.length > 0 && (
          <select
            className="min-h-10 max-w-xs rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre"
            value={sub}
            onChange={(e) => setSub(e.target.value)}
            aria-label={`${TYPE_LABEL[type]} filter`}
          >
            <option value="all">All {TYPE_LABEL[type]}</option>
            {subOptions.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        )}

        {/* Sort toggle */}
        <div className="flex rounded-xl bg-bark-soft p-0.5">
          <button
            type="button"
            onClick={() => setSortAsc(true)}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
              sortAsc ? 'bg-sand-card text-bark shadow-sm' : 'text-bark hover:text-bark'
            }`}
          >
            Oldest first
          </button>
          <button
            type="button"
            onClick={() => setSortAsc(false)}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
              !sortAsc ? 'bg-sand-card text-bark shadow-sm' : 'text-bark hover:text-bark'
            }`}
          >
            Newest first
          </button>
        </div>

        <span className="text-sm text-bark">
          {filtered.length} record{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {type === 'all' ? (
        <div className="flex flex-col gap-2">
          {sections.length === 0 ? (
            <p className="rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">
              {records.length === 0 ? 'No bookings yet' : 'No records match the filters'}
            </p>
          ) : (
            sections.map(({ t, rows }) => {
              const open = openSections.has(t);
              return (
                <section key={t} className="overflow-hidden rounded-xl border border-sand-line">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleSection(t)}
                    className="flex w-full items-center gap-2 bg-bark-soft px-3 py-2.5 text-left"
                  >
                    <span className={`text-xs text-bark transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
                    <span className="text-sm font-semibold text-bark">{TYPE_LABEL[t]}</span>
                    <span className="text-xs font-semibold text-bark-muted">
                      · {rows.length} record{rows.length === 1 ? '' : 's'}
                    </span>
                  </button>
                  {open && (
                    <div className="overflow-x-auto border-t border-sand-line px-2">
                      {recordsTable(capRows(rows), t === 'rooms')}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">{recordsTable(visible, type === 'rooms')}</div>
      )}
    </div>
  );
}


import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { confEndISO, fetchConferences, type ConferenceEvent } from '../lib/data';
import type { GridRoom } from '../lib/staffTypes';
import { blocksCoverDay } from '../lib/staffTypes';

interface Props {
  rooms: GridRoom[];
  onDateSelect?: (date: string) => void;
  selected?: string | null;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

// Format a Date as YYYY-MM-DD using local components (toISOString would shift to UTC)
function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}


// PostgREST many-to-one embeds (stay→room, room→location) arrive as
// single OBJECTS, not arrays — handle both shapes
const firstOf = <T,>(v: T[] | T | null | undefined): T | undefined =>
  Array.isArray(v) ? v[0] : (v ?? undefined);

// Short room-type labels for the narrow calendar cells:
// "Standard Double" → "Standard", "Family Room" → "Family"
const shortType = (t: string) => t.replace(/\s+(double|twin|single|room)s?$/i, '');

// Real per-day, per-location booked-room counts for the displayed month
// occupancy: dateStr -> location -> room type -> booked count
function useMonthOccupancy(year: number, month: number) {
  const [occupancy, setOccupancy] = useState<Map<string, Map<string, Map<string, number>>>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const monthStart = new Date(year, month, 1);
      const monthEnd = new Date(year, month + 1, 1);
      const { data, error } = await supabase
        .from('bookings')
        .select('id, status, stays (room_id, starts_at, ends_at, rooms ( number, type, locations ( name ) ))')
        .neq('status', 'cancelled');
      if (cancelled) return;
      if (error) {
        console.error('month occupancy failed', error);
        setOccupancy(new Map());
        setLoading(false);
        return;
      }

      const map = new Map<string, Map<string, Map<string, number>>>();
      for (const b of data ?? []) {
        for (const stay of (b as { stays?: { room_id: number; starts_at: string; ends_at: string; rooms?: { number?: string; type?: string; locations?: { name?: string } | { name?: string }[] | null } | null }[] | null }).stays ?? []) {
          const start = new Date(stay.starts_at);
          const end = new Date(stay.ends_at);
          if (end <= monthStart || start >= monthEnd) continue;
          const room = firstOf(stay.rooms);
          if (!room) continue;
          const locName = firstOf(room.locations)?.name ?? 'Rooms';
          const typeName = room.type ?? 'Room';
          const cur = new Date(start);
          while (cur < end) {
            if (cur >= monthStart && cur < monthEnd) {
              const key = cur.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
              if (!map.has(key)) map.set(key, new Map());
              const locMap = map.get(key)!;
              if (!locMap.has(locName)) locMap.set(locName, new Map());
              const typeMap = locMap.get(locName)!;
              typeMap.set(typeName, (typeMap.get(typeName) ?? 0) + 1);
            }
            cur.setDate(cur.getDate() + 1);
          }
        }
      }
      setOccupancy(map);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  return { occupancy, loading };
}

// Conferences in the displayed month: dateStr -> events (refetch on desk activity)
function useMonthConferences(year: number, month: number) {
  const [byDate, setByDate] = useState<Map<string, ConferenceEvent[]>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const from = localISO(new Date(year, month, 1));
    const to = localISO(new Date(year, month + 1, 0));
    const load = () =>
      fetchConferences(from, to)
        .then((rows) => {
          if (cancelled) return;
          const map = new Map<string, ConferenceEvent[]>();
          for (const c of rows) {
            // Multi-day events mark every day they run inside this month
            const start = c.eventDate > from ? c.eventDate : from;
            const endDay = confEndISO(c) < to ? confEndISO(c) : to;
            for (let d = new Date(start + 'T00:00:00'); localISO(d) <= endDay; d.setDate(d.getDate() + 1)) {
              const key = localISO(d);
              if (!map.has(key)) map.set(key, []);
              map.get(key)!.push(c);
            }
          }
          setByDate(map);
        })
        .catch(() => {});
    load();
    window.addEventListener('nangoma-activity-changed', load);
    return () => {
      cancelled = true;
      window.removeEventListener('nangoma-activity-changed', load);
    };
  }, [year, month]);

  return byDate;
}

export default function MonthlyGrid({ rooms, onDateSelect, selected }: Props) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [internalSelected, setInternalSelected] = useState<string | null>(localISO(today));
  const sel = selected !== undefined ? selected : internalSelected;

  const { occupancy, loading } = useMonthOccupancy(year, month);
  const conferencesByDate = useMonthConferences(year, month);

  const total = daysInMonth(year, month);
  // Day of week of the 1st, converted to Monday-based index (Mon=0 … Sun=6)
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;

  // Group rooms by location
  const groups = useMemo(() => {
    const map = new Map<string, GridRoom[]>();
    rooms.forEach((r) => {
      const loc = r.location ?? 'Rooms';
      if (!map.has(loc)) map.set(loc, []);
      map.get(loc)!.push(r);
    });
    return [...map.entries()];
  }, [rooms]);

  // Total rooms per location per type — the denominator for "available" figures
  const locTypeTotals = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    rooms.forEach((r) => {
      const loc = r.location ?? 'Rooms';
      const t = r.type ?? 'Room';
      if (!m.has(loc)) m.set(loc, new Map());
      const tm = m.get(loc)!;
      tm.set(t, (tm.get(t) ?? 0) + 1);
    });
    return m;
  }, [rooms]);

  // Rooms out of service per DAY — a dated block only subtracts the room on
  // the days it covers; a flagged room with no block rows stays out all month
  const outByDay = useMemo(() => {
    const m = new Map<string, Map<string, Map<string, number>>>();
    rooms.forEach((r) => {
      if (r.state === 'Available') return;
      const loc = r.location ?? 'Rooms';
      const t = r.type ?? 'Room';
      for (let d = 1; d <= total; d++) {
        const dateStr = localISO(new Date(year, month, d));
        if (r.blocks?.length && !blocksCoverDay(r.blocks, dateStr)) continue;
        if (!m.has(dateStr)) m.set(dateStr, new Map());
        const lm = m.get(dateStr)!;
        if (!lm.has(loc)) lm.set(loc, new Map());
        const tm = lm.get(loc)!;
        tm.set(t, (tm.get(t) ?? 0) + 1);
      }
    });
    return m;
  }, [rooms, year, month, total]);

  const prevMonth = () => {
    if (month === 0) { setMonth(11); setYear(year - 1); }
    else setMonth(month - 1);
  };
  const nextMonth = () => {
    if (month === 11) { setMonth(0); setYear(year + 1); }
    else setMonth(month + 1);
  };
  const goToday = () => {
    setYear(today.getFullYear());
    setMonth(today.getMonth());
  };

  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= total; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);

  const todayStr = localISO(today);

  return (
    <div className="flex flex-col gap-3">
      {/* Month navigation */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={prevMonth}
            className="min-h-8 w-8 rounded-md bg-bark-soft text-bark hover:bg-bark-off"
            aria-label="Previous month"
          >
            ‹
          </button>
          <h4 className="min-w-32 text-center text-base font-medium uppercase tracking-wide text-gray-900">
            {MONTHS[month]} {year}
          </h4>
          <button
            onClick={nextMonth}
            className="min-h-8 w-8 rounded-md bg-bark-soft text-bark hover:bg-bark-off"
            aria-label="Next month"
          >
            ›
          </button>
          <button
            onClick={goToday}
            className={`min-h-8 rounded-md px-3 text-sm font-semibold transition-colors ${
              year === today.getFullYear() && month === today.getMonth()
                ? 'bg-bark-soft text-bark hover:bg-bark-off'
                : 'bg-ochre text-white hover:opacity-90'
            }`}
          >
            This Month
          </button>
        </div>
      </div>

      {/* Calendar */}
      <div className="relative">
        <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="flex items-center justify-center py-1 text-xs font-semibold text-bark-muted"
          >
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={i} />;
          const dateStr = localISO(date);
          // Real per-location booked counts for this day
          const dayLocs = occupancy.get(dateStr);
          const locOccs = groups.map(([loc, locRooms]) => {
            const bookedByType = dayLocs?.get(loc) ?? new Map<string, number>();
            return {
              loc,
              n: locRooms.length,
              bookedByType,
              typeTotals: locTypeTotals.get(loc) ?? new Map<string, number>(),
              outByType: outByDay.get(dateStr)?.get(loc) ?? new Map<string, number>(),
            };
          });
          const isToday = dateStr === todayStr;
          const isSelected = dateStr === sel;
          const isPast = dateStr < todayStr;
          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => {
                setInternalSelected(dateStr);
                onDateSelect?.(dateStr);
              }}
              className={`relative flex min-h-[132px] flex-col items-start gap-1.5 overflow-hidden rounded-xl border p-2 text-left transition-colors ${
                isSelected
                  ? 'border-ochre bg-ochre-chip'
                  : isToday
                  ? 'border-ochre bg-sand-card'
                  : isPast
                  ? 'cursor-default border-sand-line bg-sand-card'
                  : 'border-sand-line bg-sand-card hover:border-ochre'
              } ${isPast ? 'opacity-60' : ''}`}
            >
              <span
                aria-hidden
                className={`pointer-events-none absolute right-1.5 top-1 text-5xl font-black leading-none ${
                  isToday
                    ? 'text-ochre opacity-30'
                    : isPast
                    ? 'text-gray-400 opacity-30'
                    : 'text-bark opacity-15'
                }`}
              >
                {date.getDate()}
              </span>
              {isToday && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-ochre">today</span>
              )}
              {isPast && (
                <span className="text-[9px] font-semibold uppercase tracking-wide text-gray-400">Booked</span>
              )}
              {(conferencesByDate.get(dateStr) ?? []).map((c) => (
                <span
                  key={c.id}
                  title={`${c.name} · ${c.venue}${c.clientName ? ` · ${c.clientName}` : ''}`}
                  className={`w-full truncate rounded-md px-1.5 py-0.5 text-[9px] font-semibold leading-tight ${
                    isToday
                      ? 'bg-green-100 text-green-800'
                      : 'bg-ochre-chip text-ochre-ink'
                  }`}
                >
                  {c.name}
                </span>
              ))}
              <div className={`mt-auto flex w-full min-w-0 ${locOccs.length > 1 ? 'divide-x divide-sand-line' : ''}`}>
                {locOccs.map((s) => {
                  const counts: [string, number][] = isPast
                    ? [...s.bookedByType.entries()]
                    : [...s.typeTotals.entries()].map(
                        ([t, tot]) =>
                          [
                            t,
                            Math.max(
                              0,
                              tot - (s.outByType.get(t) ?? 0) - (s.bookedByType.get(t) ?? 0)
                            ),
                          ] as [string, number]
                      );
                  const total = counts.reduce((sum, [, c]) => sum + c, 0);
                  return (
                    <div key={s.loc} className="flex min-w-0 flex-1 flex-col items-center px-1.5 first:pl-0 last:pr-0">
                      <span className={`block w-full truncate text-center text-[9px] font-bold uppercase tracking-wide ${isPast ? 'text-gray-400' : 'text-bark-muted'}`}>
                        {s.loc}
                      </span>
                      <span className={`block text-center text-lg font-bold leading-tight ${isPast ? 'text-gray-500' : 'text-bark'}`}>
                        {total}
                      </span>
                      <div className="flex w-full flex-col items-center gap-px">
                        {counts.map(([t, c]) => (
                          <span key={t} className={`block w-full truncate text-center text-[9px] leading-tight ${isPast ? 'text-gray-400' : 'text-bark-muted'}`}>
                            {shortType(t)} {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </button>
          );
        })}
        </div>
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-sand/60">
            <span className="inline-block h-8 w-8 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-bark-muted">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-sand-line" /> Empty
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-ochre-chip" /> Under 50%
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-ochre" /> 50–99%
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-brick-ink" /> Full
        </span>
      </div>
    </div>
  );
}

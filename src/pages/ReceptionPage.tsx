import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ALERTS, GRID_BARS, LOCATIONS } from '../lib/sampleStaff';
import {
  blockRooms, bookingAction, computeWindowBars, fetchAlerts, fetchAllBookingRows, fetchBookingFolio, fetchConferences,
  fetchInHouseGuests, fetchLocationsWithRooms, fetchUnsettledConferenceBills, setRoomState, confEndISO,
  type BookingRow, type ConferenceEvent, type LocationWithRooms,
} from '../lib/data';
import { supabase } from '../lib/supabase';
import type { AlertItem, GridBar, GridRoom, InHouseGuest } from '../lib/staffTypes';
import { blocksCoverDay } from '../lib/staffTypes';
import AlertCard from '../components/AlertCard';
import RoomGrid from '../components/RoomGrid';
import RoomDetailView from '../components/RoomDetailView';
import RecordDetailModal from '../components/RecordDetailModal';
import MonthlyGrid from '../components/MonthlyGrid';
import DayReportPanel from '../components/DayReportPanel';
import ActivityPanel from '../components/ActivityPanel';
import CompactDayGrid from '../components/CompactDayGrid';
import Legend from '../components/Legend';
import LoadingScreen from '../components/LoadingScreen';
import StaffHeader from '../components/StaffHeader';
import ServicesPanel from '../components/ServicesPanel';

type ViewMode = 'overview' | 'today' | 'monthly' | 'day';
type DeskTab = 'rooms' | 'activities' | 'events' | 'report';

function fmtDay(d: string): string {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// N day labels starting from an arbitrary ISO date, e.g. "Fri 14"
function dayLabelsFrom(startISO: string, n: number): string[] {
  const start = new Date(startISO + 'T00:00:00').getTime();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(start + i * 86_400_000);
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
  });
}

function addDaysISO(iso: string, days: number): string {
  return localISO(new Date(new Date(iso + 'T00:00:00').getTime() + days * 86_400_000));
}

function daysBetween(fromISO: string, toISO: string): number {
  return Math.round(
    (new Date(toISO + 'T00:00:00').getTime() - new Date(fromISO + 'T00:00:00').getTime()) / 86_400_000,
  );
}

export default function ReceptionPage() {
  const navigate = useNavigate();
  // Desk state persists across navigation (e.g. to the booking page and back)
  const [viewMode, setViewMode] = useState<ViewMode>(
    () => (sessionStorage.getItem('recep.viewMode') as ViewMode) ?? 'overview',
  );
  const [selectedRoom, setSelectedRoom] = useState<{
    name: string; number: number; room?: GridRoom; bars: GridBar[]; dayLabels: string[];
    folioBookingId?: number; pastDay?: boolean;
  } | null>(null);
  const [selectedFolioBookingId, setSelectedFolioBookingId] = useState<number | null>(null);
  // Scrollable days window: offset in days from today, clamped to the one-year span
  const [windowOffset, setWindowOffset] = useState(() => {
    const n = Number(sessionStorage.getItem('recep.windowOffset')) || 0;
    return Math.max(-180, Math.min(179, n));
  });
  const [searchDate, setSearchDate] = useState('');
  // Carousel slide state: while set, the old and new windows render side by
  // side and a transform transition swipes between them (photos-style).
  const [slide, setSlide] = useState<{
    dir: 'forward' | 'backward';
    prevStart: string;
    animate: boolean;
  } | null>(null);
  const [openDates, setOpenDates] = useState<string[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('recep.openDates') ?? '[]'); } catch { return []; }
  });
  const [activeDate, setActiveDate] = useState<string | null>(() => sessionStorage.getItem('recep.activeDate') || null);
  const [location, setLocation] = useState<string>(() => sessionStorage.getItem('recep.location') ?? 'all');
  // Desk tabs: Rooms | Activities | Events & Conference
  const [tab, setTab] = useState<DeskTab>(() => {
    const valid: DeskTab[] = ['rooms', 'activities', 'events', 'report'];
    const stored = sessionStorage.getItem('recep.tab') as DeskTab;
    return valid.includes(stored) ? stored : 'rooms';
  });
  // Day Report tab: one date drives both the summary figures and the activity log
  const [reportDate, setReportDate] = useState(() => sessionStorage.getItem('recep.reportDate') || localISO(new Date()));
  const [inHouse, setInHouse] = useState<InHouseGuest[]>([]);
  // Conferences across the scrollable year — feeds alerts, monthly cells, and grid strips
  const [conferences, setConferences] = useState<ConferenceEvent[]>([]);
  // Unsettled bill totals per conference — drives the "owes" alert cards
  const [confBillsOwing, setConfBillsOwing] = useState<Map<number, number>>(new Map());
  // Conference picked via a "View events" alert — prefills the events desk form
  const [eventFocus, setEventFocus] = useState<ConferenceEvent | null>(null);
  // Tab to return to when the conference detail page's Back is tapped
  const [eventReturnTab, setEventReturnTab] = useState<DeskTab>('rooms');
  const [checkoutWarn, setCheckoutWarn] = useState<{ bookingId: number; label: string; outstanding: number } | null>(null);
  // Desk panels stay mounted once visited so entered data survives tab switches
  const [visitedDesks, setVisitedDesks] = useState<Set<DeskTab>>(() => new Set([tab]));
  useEffect(() => {
    setVisitedDesks((v) => (v.has(tab) ? v : new Set(v).add(tab)));
  }, [tab]);

  // Persist desk state so navigation (booking page and back) restores everything
  useEffect(() => { sessionStorage.setItem('recep.viewMode', viewMode); }, [viewMode]);
  useEffect(() => { sessionStorage.setItem('recep.tab', tab); }, [tab]);
  useEffect(() => { sessionStorage.setItem('recep.windowOffset', String(windowOffset)); }, [windowOffset]);
  useEffect(() => { sessionStorage.setItem('recep.openDates', JSON.stringify(openDates)); }, [openDates]);
  useEffect(() => { sessionStorage.setItem('recep.activeDate', activeDate ?? ''); }, [activeDate]);
  useEffect(() => { sessionStorage.setItem('recep.location', location); }, [location]);
  useEffect(() => { sessionStorage.setItem('recep.reportDate', reportDate); }, [reportDate]);

  // Start empty (no sample flash); sample data only as fallback on fetch failure
  const [locations, setLocations] = useState<LocationWithRooms[]>([]);
  const [locLoading, setLocLoading] = useState(true);

  useEffect(() => {
    fetchLocationsWithRooms()
      .then(setLocations)
      .catch((e) => {
        console.error('locations fetch failed', e);
        setLocations(LOCATIONS.filter((l) => l.id !== 'all').map((l) => ({ id: 0, name: l.name, rooms: l.rooms })));
      })
      .finally(() => setLocLoading(false));
  }, []);

  const rooms = useMemo(
    () => (location === 'all'
      ? locations.flatMap((l) => l.rooms)
      : locations.find((l) => l.name === location)?.rooms ?? []),
    [location, locations],
  );
  // Index rooms by database ID — room names repeat across locations
  const roomIndexById = useMemo(() => {
    const m = new Map<number, number>();
    rooms.forEach((r, i) => { if (r.id !== undefined) m.set(r.id, i); });
    return m;
  }, [rooms]);
  const numColumns = 7;
  const todayISO = localISO(new Date());
  const overviewStartISO = addDaysISO(todayISO, windowOffset);
  const dayLabels = dayLabelsFrom(overviewStartISO, numColumns);
  const isOneDay = viewMode === 'today' || viewMode === 'day';
  const splitByLocation = isOneDay && location === 'all' && locations.length > 1;
  // One-day views label the actually-viewed date (opened day, not always today)
  const oneDayISO = viewMode === 'day' && activeDate ? activeDate : todayISO;
  const oneDayLabels = dayLabelsFrom(oneDayISO, 1);
  // A past opened day is historical: records only, nothing bookable
  const isPastDay = viewMode === 'day' && !!activeDate && activeDate < todayISO;

  // Shift the scrollable days window. Bars for BOTH the old and new window are
  // computed synchronously from the cached booking rows, so the carousel panels
  // are fully populated from the first frame — no network gap.
  const shiftWindow = (target: number) => {
    const clamped = Math.max(-180, Math.min(179, target));
    if (clamped === windowOffset) return;
    setSlide({
      dir: clamped >= windowOffset ? 'forward' : 'backward',
      prevStart: overviewStartISO,
      animate: false,
    });
    setWindowOffset(clamped);
  };

  // All bookings fetched ONCE (the query has no date filter — every window,
  // past or future, is pure client-side math from these rows). Refreshed on
  // desk actions, activity pings, and realtime changes — never per scroll.
  const [bookingRows, setBookingRows] = useState<BookingRow[] | null>(null);
  const [barsError, setBarsError] = useState(false);
  const windowStartISO = viewMode === 'day' && activeDate ? activeDate
    : viewMode === 'overview' ? overviewStartISO
    : todayISO;
  const windowDays = viewMode === 'overview' ? numColumns : 1;
  const bars = useMemo(
    () => (barsError ? GRID_BARS : computeWindowBars(bookingRows ?? [], windowStartISO, windowDays, roomIndexById)),
    [barsError, bookingRows, windowStartISO, windowDays, roomIndexById],
  );

  // Conferences on the single viewed day (today or an opened day) and inside
  // the scrolling 7-day window — drive the alert cards and the strips below rooms
  // A conference shows on every day it runs — multi-day events stay visible
  // (alerts + strips) until their end date, then drop off
  const dayConferences = useMemo(
    () => (isOneDay
      ? conferences.filter((c) => c.eventDate <= oneDayISO && confEndISO(c) >= oneDayISO)
      : []),
    [conferences, isOneDay, oneDayISO],
  );
  const windowConferences = useMemo(() => {
    if (viewMode !== 'overview') return [];
    const end = addDaysISO(overviewStartISO, numColumns - 1);
    return conferences.filter((c) => confEndISO(c) >= overviewStartISO && c.eventDate <= end);
  }, [conferences, viewMode, overviewStartISO, numColumns]);


  // Previous-window panels for the carousel, computed the same way
  const slidePrevStart = slide?.prevStart ?? null;
  const prevLabels = useMemo(
    () => (slidePrevStart ? dayLabelsFrom(slidePrevStart, numColumns) : []),
    [slidePrevStart, numColumns],
  );
  const prevBars = useMemo(
    () => (slidePrevStart ? computeWindowBars(bookingRows ?? [], slidePrevStart, numColumns, roomIndexById) : []),
    [slidePrevStart, bookingRows, numColumns, roomIndexById],
  );

  // Carousel timing: frame 1 paints the start position (no transition), then a
  // double-rAF flips the target so the transform transition always runs on the
  // FIRST click. Identity-guarded timeout cleans up even if transitionend is missed.
  useEffect(() => {
    if (!slide) return;
    if (!slide.animate) {
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => {
          setSlide((s) => (s && !s.animate ? { ...s, animate: true } : s));
        });
      });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    const timeout = setTimeout(() => {
      setSlide((s) => (s === slide ? null : s));
    }, 550);
    return () => clearTimeout(timeout);
  }, [slide]);

  // Availability per location for the current window, incl. family rooms.
  // A dated block only costs the room on days the block covers; a flagged
  // room with no block rows stays out for the whole window.
  const viewDays = Array.from({ length: windowDays }, (_, i) => addDaysISO(windowStartISO, i));
  const locationInfo = locations.map((l) => {
    const isFree = (r: GridRoom) =>
      (r.state === 'Available' || (!!r.blocks?.length && !viewDays.some((d) => blocksCoverDay(r.blocks, d))))
      && !bars.some((b) => {
        const br = rooms[b.room - 1];
        if (!br) return false;
        return br.id !== undefined && r.id !== undefined ? br.id === r.id : br.name === r.name;
      });
    const free = l.rooms.filter(isFree).length;
    const familyRooms = l.rooms.filter((r) => r.type === 'Family Room');
    const familyFree = familyRooms.filter(isFree).length;
    return { name: l.name, free, total: l.rooms.length, familyFree, familyTotal: familyRooms.length };
  });
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  // A conference on the viewed day surfaces as an alert card alongside the
  // operational ones — its action just opens the Events & Conference desk.
  // Finished conferences (end date passed) never alert; ones already running
  // are tagged "Ongoing".
  const displayedAlerts = useMemo(() => {
    const confAlerts: AlertItem[] = dayConferences
      .filter((c) => confEndISO(c) >= todayISO)
      .map((c) => ({
        id: 50000 + c.id,
        tag: c.eventDate <= todayISO ? 'Ongoing' : 'Conference',
        tone: (c.eventDate <= todayISO ? 'good' : 'warn') as 'good' | 'warn',
        text: `${c.name} · ${c.venue}${c.clientName ? ` · ${c.clientName}` : ''}`,
        action: 'View events',
        location: c.venue,
        kind: 'conference',
      }));
    // Unpaid conference bills alert until settled — ended conferences too,
    // since money owed doesn't age off the list
    const billAlerts: AlertItem[] = [...confBillsOwing.entries()].flatMap(([confId, total]) => {
      const c = conferences.find((x) => x.id === confId);
      if (!c || total <= 0) return [];
      return [{
        id: 60000 + confId,
        tag: 'Unpaid bill',
        tone: 'bad' as const,
        text: `${c.name} owes K${total.toLocaleString()} in conference bills`,
        action: 'View folio',
        location: c.venue,
        kind: 'conference-bill' as const,
      }];
    });
    return [...billAlerts, ...confAlerts, ...alerts];
  }, [alerts, conferences, confBillsOwing, dayConferences, todayISO]);

  // Per-location sub-grids for the compact one-day view (re-indexed bars).
  // Grouped by room ID — names repeat across locations, so name matching
  // would copy the same booking into both lodges' panels.
  const locationGroups = locations.map((l) => {
    const subIndex = new Map<string | number, number>();
    l.rooms.forEach((r, i) => subIndex.set(r.id ?? r.name, i));
    const subBars = bars
      .filter((b) => {
        const br = rooms[b.room - 1];
        return br !== undefined && subIndex.has(br.id ?? br.name);
      })
      .map((b) => {
        const br = rooms[b.room - 1];
        return { ...b, room: (subIndex.get(br.id ?? br.name) ?? 0) + 1 };
      });
    return { name: l.name, rooms: l.rooms, bars: subBars };
  });

  const loadAlerts = useCallback(() => {
    fetchAlerts()
      .then(setAlerts)
      .catch((e) => {
        console.error('alerts fetch failed', e);
        setAlerts(ALERTS);
      });
  }, []);

  const loadGuests = useCallback(() => {
    fetchInHouseGuests().then(setInHouse).catch((e) => console.error('in-house fetch failed', e));
  }, []);

  // Refetch the booking rows — grid windows recompute synchronously from them.
  const loadBars = useCallback(() => {
    fetchAllBookingRows()
      .then((rows) => {
        setBookingRows(rows);
        setBarsError(false);
      })
      .catch((e) => {
        console.error('bars fetch failed', e);
        setBarsError(true);
      });
  }, []);

  // Conferences are few — one wide fetch covers the whole scrollable year
  const loadConferences = useCallback(() => {
    const today = localISO(new Date());
    fetchConferences(addDaysISO(today, -185), addDaysISO(today, 185))
      .then(setConferences)
      .catch((e) => console.error('conferences fetch failed', e));
    fetchUnsettledConferenceBills()
      .then(setConfBillsOwing)
      .catch(() => {}); // conference_bills table may not exist yet
  }, []);

  useEffect(() => {
    loadAlerts();
    loadGuests();
    loadConferences();
  }, [loadAlerts, loadGuests, loadConferences]);

  // Live updates: a bill attached anywhere (bar portal, another device, the
  // Activities tab) refreshes the alerts + in-house balances instantly.
  useEffect(() => {
    const refresh = () => {
      loadAlerts();
      loadGuests();
      loadBars();
      loadConferences();
    };
    const onPing = () => refresh();
    window.addEventListener('nangoma-activity-changed', onPing);
    const channel = supabase
      .channel('reception-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'charges' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conferences' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conference_bills' }, refresh)
      .subscribe();
    return () => {
      window.removeEventListener('nangoma-activity-changed', onPing);
      supabase.removeChannel(channel);
    };
  }, [loadAlerts, loadGuests, loadBars, loadConferences]);

  useEffect(() => {
    loadBars();
  }, [loadBars]);

  // Checkout warns when the guest still owes extras — doesn't block. Returns
  // true when the action was consumed by the warning (nothing else should run).
  const checkoutWithWarning = async (bookingId: number, label: string): Promise<boolean> => {
    try {
      const folio = await fetchBookingFolio(bookingId);
      if (folio && folio.outstanding > 0) {
        setCheckoutWarn({ bookingId, label, outstanding: folio.outstanding });
        return true;
      }
    } catch (e) {
      console.error('folio check failed', e);
    }
    return false;
  };

  const handleAction = async (verb: string, bar: GridBar) => {
    if (!bar.bookingId) return;
    if (verb === 'checkout' && await checkoutWithWarning(bar.bookingId, bar.label)) return;
    const err = await bookingAction(verb, bar.bookingId, bar.label);
    if (err) console.error('action failed', err);
    loadBars();
    loadAlerts();
    loadGuests();
  };

  const confirmCheckout = async () => {
    if (!checkoutWarn) return;
    const err = await bookingAction('checkout', checkoutWarn.bookingId, checkoutWarn.label);
    if (err) {
      console.error('checkout failed', err);
    } else {
      setSelectedFolioBookingId((current) => current === checkoutWarn.bookingId ? null : current);
    }
    setCheckoutWarn(null);
    loadBars();
    loadAlerts();
    loadGuests();
  };

  const checkoutFromFolio = async (bookingId: number, guest: string, room: string) => {
    const label = `${guest} · ${room}`;
    if (await checkoutWithWarning(bookingId, label)) return;
    const err = await bookingAction('checkout', bookingId, label);
    if (err) {
      console.error('checkout failed', err);
      return;
    }
    setSelectedFolioBookingId(null);
    loadBars();
    loadAlerts();
    loadGuests();
  };

  const handleSetState = async (state: string, until?: string): Promise<string | null> => {
    if (!selectedRoom?.room?.id) return null;
    const err = until
      ? await blockRooms([selectedRoom.room.id], state, new Date().toISOString(), until, selectedRoom.name)
      : await setRoomState(selectedRoom.room.id, state, selectedRoom.name);
    if (err) return err; // keep the modal open so the message is visible
    setSelectedRoom(null);
    fetchLocationsWithRooms().then(setLocations).catch(() => {});
    loadBars();
    loadAlerts();
    return null;
  };

  const openDate = (dateStr: string) => {
    setOpenDates((p) => (p.includes(dateStr) ? p : [...p, dateStr]));
    setActiveDate(dateStr);
    setViewMode('day');
  };

  const closeDate = (d: string) => {
    setOpenDates((prev) => {
      const next = prev.filter((x) => x !== d);
      if (activeDate === d) {
        if (next.length > 0) {
          setActiveDate(next[next.length - 1]);
          setViewMode('day');
        } else {
          setActiveDate(null);
          setViewMode('monthly');
        }
      }
      return next;
    });
  };

  // Alert actions: balance alerts open the booking folio; held rooms release;
  // booking alerts check in / check out.
  const handleAlert = async (id: number) => {
    const alert = displayedAlerts.find((a) => a.id === id);
    const kind = alert?.kind ?? (id >= 40000 ? 'balance' : id >= 30000 ? 'hold' : id >= 20000 ? 'checkin' : 'checkout');

    // Conference alerts open the events desk with that conference loaded —
    // a fresh object each click so re-opening the same one re-applies it
    if (kind === 'conference' || kind === 'conference-bill') {
      const conf = conferences.find((c) => c.id === id - (id >= 60000 ? 60000 : 50000));
      setEventReturnTab(tab);
      setEventFocus(conf ? { ...conf } : null);
      setTab('events');
      return;
    }
    if (kind === 'balance') {
      const bookingId = alert?.bookingId ?? (id >= 40000 ? id - 40000 : undefined);
      if (bookingId === undefined) return;
      setSelectedRoom(null);
      setSelectedFolioBookingId(bookingId);
      return;
    }
    if (kind === 'hold') {
      const err = await setRoomState(alert?.roomId ?? id - 30000, 'ready', 'held room');
      if (err) console.error('release failed', err);
      fetchLocationsWithRooms().then(setLocations).catch(() => {});
      loadBars();
    } else {
      // Prefer the stored bookingId — the offset decode collides once booking
      // serials grow past the 10k/20k alert ranges
      const bookingId = alert?.bookingId ?? (id >= 20000 ? id - 20000 : id - 10000);
      const verb = kind === 'checkin' ? 'checkin' : 'checkout';
      // Label from the alert text: "Guest · Room N · …" → "Guest · Room N"
      const label = alert ? alert.text.split(' · ').slice(0, 2).join(' · ') : 'alert action';
      if (verb === 'checkout' && await checkoutWithWarning(bookingId, label)) return;
      const err = await bookingAction(verb, bookingId, label);
      if (err) console.error(`${verb} failed`, err);
      loadBars();
      loadGuests();
    }
    loadAlerts();
  };

  if (locLoading) return <LoadingScreen />;

  return (
    <div className="min-h-screen bg-white font-sans text-bark">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-6 lg:px-8">
        <StaffHeader
          role="Reception"
          who="[Receptionist name]"
          locations={locations}
          location={location}
          onLocationChange={setLocation}
          menuItems={
            <>
              <Link
                to="/reception/finance"
                className="min-h-10 rounded-lg px-3 text-left text-sm font-semibold text-bark hover:bg-sand-line"
              >
                Finance
              </Link>
              <Link
                to="/reception/logs"
                className="min-h-10 rounded-lg px-3 text-left text-sm font-semibold text-bark hover:bg-sand-line"
              >
                Logs
              </Link>
              <Link
                to="/reception/records"
                className="min-h-10 rounded-lg px-3 text-left text-sm font-semibold text-bark hover:bg-sand-line"
              >
                Records
              </Link>
            </>
          }
        />

        <div className="flex gap-3 overflow-x-auto pb-2">
          {displayedAlerts.length === 0 ? (
            <p className="text-sm text-bark-muted">No alerts — all clear</p>
          ) : (
            displayedAlerts.map((a) => (
              <div key={a.id} className="flex-shrink-0 min-w-[280px]">
                <AlertCard item={a} onAction={handleAlert} />
              </div>
            ))
          )}
        </div>

        {/* Desk tabs: rooms, activities, conferences, and point-of-sale */}
        <div className="flex w-fit flex-wrap items-center gap-4 border-b border-gray-200">
          {([['rooms', 'Rooms'], ['activities', 'Activities'], ['events', 'Events & Conference'], ['report', 'Day Report']] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-1 py-1.5 text-sm uppercase text-gray-600 transition-colors hover:text-gray-900 ${
                tab === id ? 'border-b-2 border-gray-900 text-gray-900' : 'border-b-2 border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {visitedDesks.has('activities') && (
          <div className={tab === 'activities' ? '' : 'hidden'}>
            <ServicesPanel
              category="activity"
              title="Activities"
              inHouse={inHouse}
              onChanged={() => { loadAlerts(); loadGuests(); }}
            />
          </div>
        )}
        {visitedDesks.has('events') && (
          <div className={tab === 'events' ? '' : 'hidden'}>
            <ServicesPanel
              category="event"
              title="Events & Conference"
              inHouse={inHouse}
              focusConference={eventFocus}
              onExitDetail={() => setTab(eventReturnTab)}
              onChanged={() => { loadAlerts(); loadGuests(); loadBars(); }}
            />
          </div>
        )}
        {tab === 'report' && (
          <div className="flex flex-col gap-4">
            {/* One date drives the whole tab — summary figures and activity log */}
            <div className="flex w-fit items-center gap-1.5">
              {reportDate !== todayISO && (
                <button
                  type="button"
                  onClick={() => setReportDate(todayISO)}
                  className="min-h-9 rounded-lg bg-bark-soft px-3 text-sm font-semibold text-bark hover:bg-sand-line"
                >
                  Today
                </button>
              )}
              <button
                type="button"
                onClick={() => setReportDate(addDaysISO(reportDate, -1))}
                aria-label="Previous day"
                className="flex min-h-9 w-9 items-center justify-center rounded-lg bg-bark-soft text-bark hover:bg-sand-line"
              >
                ‹
              </button>
              <span className="min-w-[10rem] text-center text-sm font-semibold text-bark">
                {new Date(reportDate + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
              <button
                type="button"
                onClick={() => setReportDate(addDaysISO(reportDate, 1))}
                aria-label="Next day"
                className="flex min-h-9 w-9 items-center justify-center rounded-lg bg-bark-soft text-bark hover:bg-sand-line"
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-1 items-start gap-4">
              <DayReportPanel
                date={reportDate}
                onOpenConference={(c) => {
                  setEventReturnTab(tab);
                  setEventFocus({ ...c });
                  setTab('events');
                }}
              />
              <ActivityPanel fixedDate={reportDate} />
            </div>
          </div>
        )}

        {tab === 'rooms' && (
        <>
        <div className="flex flex-wrap items-center gap-4 border-b border-gray-200">
          <button
            onClick={() => {
              setViewMode('today');
            }}
            className={`px-1 py-1.5 text-sm uppercase transition-colors hover:text-gray-900 ${
              viewMode === 'today'
                ? 'border-b-2 border-gray-900 text-gray-900'
                : 'border-b-2 border-transparent text-gray-600'
            }`}
          >
            Today
          </button>
          <button
            onClick={() => setViewMode('overview')}
            className={`px-1 py-1.5 text-sm uppercase transition-colors hover:text-gray-900 ${
              viewMode === 'overview'
                ? 'border-b-2 border-gray-900 text-gray-900'
                : 'border-b-2 border-transparent text-gray-600'
            }`}
          >
            Days
          </button>
          <button
            onClick={() => {
              setViewMode('monthly');
            }}
            className={`px-1 py-1.5 text-sm uppercase transition-colors hover:text-gray-900 ${
              viewMode === 'monthly'
                ? 'border-b-2 border-gray-900 text-gray-900'
                : 'border-b-2 border-transparent text-gray-600'
            }`}
          >
            Monthly
          </button>
          {openDates.map((d) => {
            const isActive = viewMode === 'day' && activeDate === d;
            return (
              <span
                key={d}
                className={`flex items-center gap-1 rounded-full text-sm font-semibold ${
                  isActive ? 'bg-bark-deep text-sand-card' : 'bg-bark-soft text-bark'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveDate(d);
                    setViewMode('day');
                  }}
                  className="rounded-l-full py-1 pl-3 pr-1.5 hover:opacity-80"
                >
                  {fmtDay(d)}
                </button>
                <button
                  type="button"
                  onClick={() => closeDate(d)}
                  className="rounded-r-full py-1 pr-2.5 text-xs opacity-70 hover:opacity-100"
                  aria-label={`Close ${fmtDay(d)}`}
                >
                  ✕
                </button>
              </span>
            );
          })}
          {viewMode !== 'monthly' && <Legend />}
          <Link
            to="/reception/booking"
            className="ml-auto rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors flex items-center justify-center"
          >
            New Booking
          </Link>
        </div>

        <div className="flex flex-col items-start gap-4 lg:flex-row">
          <section className="relative flex w-full min-w-0 flex-1 flex-col gap-3 overflow-hidden rounded-2xl border border-sand-line bg-sand-card p-4">
            {viewMode === 'overview' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">
                    Days
                  </h3>
                  {viewMode === 'overview' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => shiftWindow(windowOffset - 2)}
                        disabled={windowOffset <= -180}
                        className="px-1 text-sm font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-40"
                        aria-label="2 days back"
                        title="2 days back"
                      >
                        ◀
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftWindow(windowOffset + 2)}
                        disabled={windowOffset >= 179}
                        className="px-1 text-sm font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-40"
                        aria-label="2 days forward"
                        title="2 days forward"
                      >
                        ▶
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftWindow(0)}
                        disabled={windowOffset === 0}
                        className="px-1 text-sm font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-40"
                      >
                        Current
                      </button>
                      <input
                        type="date"
                        value={searchDate}
                        onChange={(e) => {
                          const picked = e.target.value;
                          setSearchDate(picked);
                          if (!picked) return;
                          const target = daysBetween(todayISO, picked) - 3;
                          shiftWindow(target);
                        }}
                        className="rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-700"
                        aria-label="Search a day"
                        title="Search a day — the grid centres on it"
                      />
                    </div>
                  )}
                </div>
                {viewMode === 'overview' && (
                  <span className="text-[13px] font-semibold text-gray-700">
                    {location === 'all'
                      ? locationInfo.map((a) => `${a.name} ${a.free}/${a.total}`).join(' · ')
                      : (() => {
                          const info = locationInfo.find((x) => x.name === location);
                          return info
                            ? `${info.free}/${info.total} available${info.familyTotal > 0 ? ` · Family ${info.familyFree}/${info.familyTotal}` : ''}`
                            : '';
                        })()}
                  </span>
                )}
                {viewMode === 'overview' && (
                  <span className="text-[13px] text-bark-muted">
                    {`${fmtDay(overviewStartISO)} → ${fmtDay(addDaysISO(overviewStartISO, numColumns - 1))} · Click a day to open it`}
                  </span>
                )}
              </div>
            )}
            {viewMode === 'day' && activeDate && (
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-medium uppercase tracking-wide text-gray-900">{fmtDay(activeDate)}</h3>
                {isPastDay ? (
                  <span className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-500">
                    Records only
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`/reception/booking?date=${activeDate}`)}
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Book for this day
                  </button>
                )}
              </div>
            )}
            <div className="relative">
              {viewMode === 'monthly' ? (
              <MonthlyGrid
                rooms={rooms}
                selected={activeDate}
                onDateSelect={openDate}
              />
            ) : splitByLocation ? (
              /* One-day views on All Locations: info above each panel, panels side by side */
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {locationGroups.map((g, gi) => {
                  const info = locationInfo[gi];
                  return (
                    <div key={g.name} className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">{g.name}</h4>
                        {!isPastDay && (
                          <>
                            <span className="text-[11px] font-semibold text-green-600">{info.free}/{info.total} available</span>
                            {info.familyTotal > 0 && (
                              <span className="text-[11px] font-semibold text-ochre-ink">
                                Family {info.familyFree}/{info.familyTotal}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <section className="flex flex-col gap-2 rounded-2xl border border-sand-line bg-sand-card p-3 xl:h-80">
                        <div className="min-h-0 flex-1 overflow-y-auto">
                          <CompactDayGrid
                            rooms={g.rooms}
                            bars={g.bars}
                            dayISO={oneDayISO}
                            canAct={isPastDay ? undefined : true}
                            onAction={isPastDay ? undefined : handleAction}
                            recordsOnly={isPastDay}
                            onRoomClick={(roomNumber) => {
                              const room = g.rooms[roomNumber - 1];
                              setSelectedRoom({ name: room.name, number: roomNumber, room, bars: g.bars, dayLabels: oneDayLabels, pastDay: isPastDay });
                            }}
                          />
                        </div>
                      </section>
                    </div>
                  );
                })}
              </div>
            ) : viewMode === 'overview' ? (
              /* The room-names column stays put; only the day columns slide.
                 The carousel strip lives inside RoomGrid. */
              <RoomGrid
                days={dayLabels}
                rooms={rooms}
                bars={bars}
                onRoomClick={(roomNumber) => {
                  const room = rooms[roomNumber - 1];
                  setSelectedRoom({ name: room.name, number: roomNumber, room, bars, dayLabels });
                }}
                onDayClick={(dayIndex) => openDate(addDaysISO(overviewStartISO, dayIndex))}
                startDate={overviewStartISO}
                canAct
                onAction={handleAction}
                slide={slide ? {
                  dir: slide.dir,
                  animate: slide.animate,
                  prevDays: prevLabels,
                  prevBars,
                  prevStartDate: slide.prevStart,
                  onDone: () => setSlide((s) => (s === slide ? null : s)),
                } : undefined}
              />
            ) : (
              /* One-day view, single location: info above the panel, compact 2-by-2 grid */
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">
                    {locationInfo.find((x) => x.name === location)?.name ?? location}
                  </h4>
                  {!isPastDay && (() => {
                    const info = locationInfo.find((x) => x.name === location);
                    return info ? (
                      <>
                        <span className="text-[11px] font-semibold text-green-600">{info.free}/{info.total} available</span>
                        {info.familyTotal > 0 && (
                          <span className="text-[11px] font-semibold text-ochre-ink">
                            Family {info.familyFree}/{info.familyTotal}
                          </span>
                        )}
                      </>
                    ) : null;
                  })()}
                </div>
                <section className="flex flex-col gap-2 rounded-2xl border border-sand-line bg-sand-card p-3 xl:h-80">
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <CompactDayGrid
                      rooms={rooms}
                      bars={bars}
                      dayISO={oneDayISO}
                      canAct={isPastDay ? undefined : true}
                      onAction={isPastDay ? undefined : handleAction}
                      recordsOnly={isPastDay}
                      onRoomClick={(roomNumber) => {
                        const room = rooms[roomNumber - 1];
                        setSelectedRoom({ name: room.name, number: roomNumber, room, bars, dayLabels: oneDayLabels, pastDay: isPastDay });
                      }}
                    />
                  </div>
                </section>
              </div>
            )}
            </div>

            {/* Conferences beneath the rooms — the viewed day, or every
                conference inside the scrolling window on the Days view */}
            {viewMode !== 'monthly' && (() => {
              const shown = isOneDay ? dayConferences : windowConferences;
              if (shown.length === 0) return null;
              return (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ochre/40 bg-ochre-chip/40 px-3 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ochre-ink">
                    {shown.length === 1 ? 'Conference' : 'Conferences'}
                  </span>
                  {shown.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setEventReturnTab(tab); setEventFocus({ ...c }); setTab('events'); }}
                      title={c.clientName ? `Client: ${c.clientName} — open details` : 'Open conference details'}
                      className="flex items-center gap-1.5 rounded-full bg-sand-card px-3 py-1.5 text-xs font-semibold text-bark hover:bg-ochre-chip"
                    >
                      {!isOneDay && (
                        <span className="text-ochre-ink">{fmtDay(c.eventDate)}</span>
                      )}
                      {c.name}
                      <span className="font-normal text-bark-muted">· {c.venue}</span>
                    </button>
                  ))}
                </div>
              );
            })()}

          </section>
        </div>
        </>
        )}
      </div>

      {selectedRoom && (
        <RoomDetailView
          roomName={selectedRoom.name}
          roomNumber={selectedRoom.number}
          room={selectedRoom.room}
          bars={selectedRoom.bars}
          dayLabels={selectedRoom.dayLabels}
          folioBookingId={selectedRoom.folioBookingId}
          onSetState={handleSetState}
          canBook={!selectedRoom.pastDay}
          canBill
          pastDay={selectedRoom.pastDay}
          onBillingChanged={() => { loadAlerts(); loadGuests(); }}
          onClose={() => setSelectedRoom(null)}
        />
      )}

      {selectedFolioBookingId !== null && (
        <RecordDetailModal
          bookingId={selectedFolioBookingId}
          onClose={() => setSelectedFolioBookingId(null)}
          onCheckout={checkoutFromFolio}
          canSettle
          onChanged={() => { loadAlerts(); loadGuests(); loadBars(); }}
        />
      )}

      {/* Checkout warning — guest still owes extras (warn only, never blocks) */}
      {checkoutWarn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark/40 p-4" onClick={() => setCheckoutWarn(null)}>
          <div
            className="flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-sans text-xl font-semibold">Unpaid extras</h3>
            <p className="text-sm">
              This guest still owes <span className="font-bold">K{checkoutWarn.outstanding.toLocaleString()}</span> in extras.
              Check out anyway?
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => setCheckoutWarn(null)}
                className="min-h-11 flex-1 rounded-xl bg-bark-soft px-3.5 text-sm font-semibold text-bark hover:bg-bark-off"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmCheckout}
                className="min-h-11 flex-1 rounded-xl bg-brick-ink px-3.5 text-sm font-semibold text-sand-card hover:brightness-110"
              >
                Check out anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

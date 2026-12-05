import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  addConferenceBill, addRoomCharge, createBooking, createBookingAcrossLocations, deleteConference,
  fetchConferenceBills, fetchConferences, fetchLocationsWithRooms, fetchMenuItems,
  fetchUnsettledConferenceBills,
  fetchServices, fetchVacancyData, recordConference, recordExtraPayment, recordWalkinPayment,
  roomBlockState, settleConferenceBills, confEndISO,
} from '../lib/data';
import type { GridRoom, InHouseGuest, MenuItem, Service, ServiceInvoice } from '../lib/staffTypes';
import type { ConferenceBill, ConferenceEvent, LocationWithRooms, VacancyData } from '../lib/data';
import ServiceInvoiceModal from './ServiceInvoiceModal';
import ActivitySalesList from './ActivitySalesList';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';
const SPINNER = <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />;
const METHODS = ['Mobile money', 'Cash', 'Bank transfer'];
const CONFERENCE_VENUES = ['Conference Room', 'Bar & Restaurant', 'Farm House'] as const;
// Buffet isn't a menu item — it's added with a per-person price entered here
const BUFFET_ID = -1;

// Conference event dates are plain YYYY-MM-DD — parse as local, never UTC
const confDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

interface Props {
  category: 'activity' | 'event';
  title: string;
  inHouse: InHouseGuest[];
  // Set by a "View events" alert — loads that conference into the form
  focusConference?: ConferenceEvent | null;
  onChanged?: () => void; // reload alerts/balances after a payment
  // Called when Back is tapped on a detail page opened from outside the desk
  // (alert / conference chip) — the parent navigates back to that page
  onExitDetail?: () => void;
}

// Activities / Events & Conference desk: activities use a price list, while
// conference charges are entered per booking.
export default function ServicesPanel({ category, title, inHouse, focusConference, onChanged, onExitDetail }: Props) {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState<{ id: number; name: string; price: number; qty: number }[]>([]);
  const [conferenceVenue, setConferenceVenue] = useState<(typeof CONFERENCE_VENUES)[number]>('Conference Room');
  const [conferenceName, setConferenceName] = useState('');
  const [conferenceDate, setConferenceDate] = useState(() => localISO(new Date()));
  const [conferenceEndDate, setConferenceEndDate] = useState('');
  const [conferenceAmount, setConferenceAmount] = useState('');
  const [conferenceNotes, setConferenceNotes] = useState('');
  const [client, setClient] = useState<'outside' | 'inhouse'>('outside');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [method, setMethod] = useState(METHODS[0]);
  const [guestKey, setGuestKey] = useState('');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuLines, setMenuLines] = useState<{ id: number; name: string; section: 'restaurant' | 'bar'; price: number; qty: number }[]>([]);
  const [menuPickerOpen, setMenuPickerOpen] = useState(false);
  const [openMenuSection, setOpenMenuSection] = useState<'restaurant' | 'bar' | null>(null);
  const [menuSearch, setMenuSearch] = useState<Record<'restaurant' | 'bar', string>>({ restaurant: '', bar: '' });
  const [buffetPerPerson, setBuffetPerPerson] = useState('');
  const [includeAccommodation, setIncludeAccommodation] = useState(false);
  const [accommodationPanelOpen, setAccommodationPanelOpen] = useState(false);
  const [accommodationLocations, setAccommodationLocations] = useState<LocationWithRooms[]>([]);
  const [vacancy, setVacancy] = useState<VacancyData | null>(null);
  const [arrival, setArrival] = useState('');
  const todayStr = localISO(new Date());
  const [nights, setNights] = useState(1);
  const [accommodationRooms, setAccommodationRooms] = useState<number[]>([]);
  const [busy, setBusy] = useState<'pay' | 'charge' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [invoiceDoc, setInvoiceDoc] = useState<ServiceInvoice | null>(null);
  const [chargedInput, setChargedInput] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [conferences, setConferences] = useState<ConferenceEvent[]>([]);
  // Unsettled bill totals per conference — "owes" badges + keep debtors listed
  const [confOwing, setConfOwing] = useState<Map<number, number>>(new Map());
  const [confDeleteBusy, setConfDeleteBusy] = useState<number | null>(null);
  const [eventFormOpen, setEventFormOpen] = useState(false);
  // Activities desk: the sale form opens in a modal from "+ New sale"
  const [saleFormOpen, setSaleFormOpen] = useState(false);
  // Conference detail view: read-only event + its bill folio
  const [viewingConference, setViewingConference] = useState<ConferenceEvent | null>(null);
  const [confBills, setConfBills] = useState<ConferenceBill[]>([]);
  const [billLines, setBillLines] = useState<{ id: number; name: string; section: 'restaurant' | 'bar' | 'custom'; price: number; qty: number }[]>([]);
  const [billSection, setBillSection] = useState<'restaurant' | 'bar'>('restaurant');
  const [billBuffetPerPerson, setBillBuffetPerPerson] = useState('');
  const [billCustomName, setBillCustomName] = useState('');
  const [billCustomPrice, setBillCustomPrice] = useState('');
  const [billMethod, setBillMethod] = useState(METHODS[0]);
  const [billInvoiceNumber, setBillInvoiceNumber] = useState('');
  const [billBusy, setBillBusy] = useState<'add' | 'settle' | null>(null);
  const [billError, setBillError] = useState<string | null>(null);
  const [billSaved, setBillSaved] = useState<string | null>(null);
  // The add-bill picker hides behind a button — it's a long menu list
  const [billFormOpen, setBillFormOpen] = useState(false);

  const load = useCallback(() => {
    if (category === 'event') {
      setServices([]);
      setLoading(false);
      return;
    }
    fetchServices(category)
      .then(setServices)
      .catch((e) => setError(e.message ?? 'Failed to load services'))
      .finally(() => setLoading(false));
  }, [category]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (category !== 'event') return;
    Promise.all([fetchMenuItems(), fetchLocationsWithRooms(), fetchVacancyData()])
      .then(([menu, locations, available]) => {
        setMenuItems(menu);
        setAccommodationLocations(locations);
        setVacancy(available);
      })
      .catch((e) => setError(e.message ?? 'Failed to load conference options'));
  }, [category]);

  // Recorded conferences feed the calendar, day alerts, and this list —
  // refetch whenever a desk action pings (a save pings from recordConference)
  useEffect(() => {
    if (category !== 'event') return;
    const loadConferences = () =>
      fetchConferences('2000-01-01', '2100-01-01')
        .then(setConferences)
        .catch(() => {});
    const loadAll = () => {
      loadConferences();
      fetchUnsettledConferenceBills().then(setConfOwing).catch(() => {});
    };
    loadAll();
    window.addEventListener('nangoma-activity-changed', loadAll);
    return () => window.removeEventListener('nangoma-activity-changed', loadAll);
  }, [category]);

  const resetBillDraft = () => {
    setBillLines([]);
    setBillBuffetPerPerson('');
    setBillCustomName('');
    setBillCustomPrice('');
    setBillError(null);
    setBillSaved(null);
    setBillFormOpen(false);
  };

  // True when the detail page was opened from an alert/chip rather than the
  // desk's own list — Back then returns to the page the user came from
  const [detailFromFocus, setDetailFromFocus] = useState(false);

  // Exit animation flag — closeEventPage keeps the page mounted ~160ms so
  // animate-out classes can play before the unmount
  const [pageClosing, setPageClosing] = useState(false);
  const closeEventPage = (apply: () => void) => {
    setPageClosing(true);
    window.setTimeout(() => {
      apply();
      setPageClosing(false);
    }, 160);
  };

  const openConferenceDetail = (c: ConferenceEvent) => {
    setEventFormOpen(false);
    setViewingConference(c);
    setDetailFromFocus(false);
    resetBillDraft();
  };

  const closeConferenceDetail = () => {
    const fromFocus = detailFromFocus;
    closeEventPage(() => {
      setViewingConference(null);
      setDetailFromFocus(false);
      if (fromFocus) onExitDetail?.();
    });
  };

  // Bills ride on the conference folio — refetch on open and whenever a desk
  // action pings (a bill save or settle pings from the data layer)
  useEffect(() => {
    if (!viewingConference) {
      setConfBills([]);
      return;
    }
    const loadBills = () =>
      fetchConferenceBills(viewingConference.id)
        .then(setConfBills)
        .catch(() => {});
    loadBills();
    window.addEventListener('nangoma-activity-changed', loadBills);
    return () => window.removeEventListener('nangoma-activity-changed', loadBills);
  }, [viewingConference]);

  // "View events" on a conference alert opens that conference's detail page
  useEffect(() => {
    if (!focusConference) return;
    openConferenceDetail(focusConference);
    setDetailFromFocus(true);
  }, [focusConference]);

  const active = services.filter((s) => s.active);
  // Conferences are always paid directly by the client — only activities
  // can be charged to an in-house guest's room
  const isOutside = category === 'event' || client === 'outside';
  const numericConferenceAmount = Number(conferenceAmount);
  const hasConference = category === 'event'
    && conferenceAmount.trim() !== ''
    && Number.isFinite(numericConferenceAmount)
    && conferenceDate.trim() !== ''
    && numericConferenceAmount > 0;
  const conferenceLabel = `${conferenceName.trim() ? `${conferenceName.trim()} at ` : ''}${conferenceVenue}${conferenceDate ? ` · ${new Date(conferenceDate + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}`;
  const conferenceLines = hasConference
    ? [{ id: 0, name: `Conference - ${conferenceLabel}`, price: numericConferenceAmount, qty: 1 }]
    : [];
  const chargeLines = category === 'event' ? conferenceLines : lines;
  const serviceTotal = chargeLines.reduce((s, l) => s + l.qty * l.price, 0);
  const menuTotal = menuLines.reduce((s, l) => s + l.qty * l.price, 0);
  const selectedRoomEntries = accommodationLocations.flatMap((location) =>
    location.rooms
      .filter((room) => room.id !== undefined && accommodationRooms.includes(room.id))
      .map((room) => ({ location, room })),
  );
  const selectedRooms = selectedRoomEntries.map(({ room }) => room);
  const accommodationTotal = includeAccommodation && isOutside
    ? selectedRooms.reduce((sum, room) => sum + (room.rate ?? 0) * nights, 0)
    : 0;
  const total = serviceTotal + menuTotal + accommodationTotal;
  // Discount: the receptionist enters the sum actually charged — the gap to
  // the list-price total shows as the discount given. Invalid/blank = full price.
  const chargedNum = Number(chargedInput);
  const charged = chargedInput.trim() !== '' && Number.isFinite(chargedNum) && chargedNum > 0 && chargedNum < total
    ? chargedNum
    : total;
  const discount = total - charged;
  const invoiceItems = [
    ...(includeAccommodation && isOutside
      ? selectedRooms.map((room) => ({
          name: `${room.location ?? 'Lodge'} · Room ${room.name} accommodation`,
          qty: nights,
          price: room.rate ?? 0,
        }))
      : []),
    ...chargeLines.map(({ name, qty, price }) => ({ name, qty, price })),
    ...menuLines.map(({ name, qty, price, section }) => ({
      name: `${section === 'bar' ? 'Bar' : 'Restaurant'} · ${name}`,
      qty,
      price,
    })),
    ...(discount > 0 ? [{ name: 'Discount given', qty: 1, price: -discount }] : []),
  ];
  const description = invoiceItems
    .map((l) => {
      const base = l.qty > 1 ? `${l.qty}× ${l.name}` : l.name;
      // Negative lines (discounts) carry their amount so records show it clearly
      return l.price < 0 ? `${base} −K${Math.abs(l.price).toLocaleString()}` : base;
    })
    .join(', ');
  const transactionDescription = [
    description,
    category === 'event' && conferenceNotes.trim() ? `Notes: ${conferenceNotes.trim()}` : '',
  ].filter(Boolean).join(' · ');
  // Composite key — a multi-room booking produces one entry per room
  const selectedGuest = inHouse.find((g) => `${g.bookingId}:${g.roomId}` === guestKey);

  const roomIsAvailable = (room: GridRoom, locationName: string, availability = vacancy) => {
    const vacancyRoom = availability?.rooms.find(
      (candidate) => room.id !== undefined
        ? candidate.id === room.id
        : candidate.locationName === locationName && candidate.number === room.name,
    );
    if (!vacancyRoom || !arrival || arrival < todayStr || nights < 1 || !availability) return false;
    const checkIn = new Date(`${arrival}T14:00:00`);
    const checkOut = new Date(`${arrival}T00:00:00`);
    checkOut.setDate(checkOut.getDate() + nights);
    checkOut.setHours(10, 0, 0, 0);
    // Dated blocks only bar the overlapping window; a non-ready room with
    // live block rows opens up again outside them
    if (roomBlockState(availability.blocks, vacancyRoom.id, checkIn, checkOut)) return false;
    if (vacancyRoom.state.toLowerCase() !== 'ready'
        && !availability.blocks.some((b) => b.room_id === vacancyRoom.id)) return false;
    return !availability.stays.some(
      (stay) => stay.room_id === vacancyRoom.id
        && new Date(stay.starts_at) < checkOut
        && new Date(stay.ends_at) > checkIn,
    );
  };
  const availableRoomsByLocation = accommodationLocations.map((location) => ({
    ...location,
    availableRooms: location.rooms.filter(
      (room) => room.id !== undefined && roomIsAvailable(room, location.name),
    ),
  }));

  const addLine = (s: Service) =>
    setLines((prev) => {
      const i = prev.findIndex((l) => l.id === s.id);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], qty: next[i].qty + 1 };
        return next;
      }
      return [...prev, { id: s.id, name: s.name, price: s.price, qty: 1 }];
    });

  const bump = (id: number, delta: number) =>
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0));

  const reset = (msg: string) => {
    setLines([]);
    setConferenceName('');
    setConferenceAmount('');
    setConferenceDate(localISO(new Date()));
    setConferenceEndDate('');
    setConferenceNotes('');
    setMenuLines([]);
    setMenuPickerOpen(false);
    setOpenMenuSection(null);
    setMenuSearch({ restaurant: '', bar: '' });
    setBuffetPerPerson('');
    setGuestName('');
    setGuestPhone('');
    setInvoiceNumber('');
    setGuestKey('');
    setIncludeAccommodation(false);
    setAccommodationPanelOpen(false);
    setAccommodationRooms([]);
    setArrival('');
    setNights(1);
    setChargedInput('');
    setEventFormOpen(false);
    setSaved(msg);
    onChanged?.();
  };

  // Conferences are dated events — the calendar, alerts, and grids read from
  // the conferences table. Failure here must never block a recorded payment.
  const saveConferenceRow = async (invoice?: string): Promise<string | null> => {
    if (category !== 'event' || !hasConference) return null;
    return recordConference({
      name: conferenceName.trim() || 'Conference',
      venue: conferenceVenue,
      eventDate: conferenceDate,
      // Blank or earlier-than-start end dates mean a single-day event
      endDate: conferenceEndDate && conferenceEndDate >= conferenceDate ? conferenceEndDate : undefined,
      clientName: guestName.trim() || undefined,
      amount: numericConferenceAmount,
      invoice,
      notes: conferenceNotes.trim() || undefined,
    });
  };

  // Removing the calendar entry only — the payment/booking it was recorded
  // with stays untouched
  const removeConference = async (c: ConferenceEvent) => {
    if (!window.confirm(`Remove "${c.name}" (${confDate(c.eventDate)} · ${c.venue}) from the calendar?`)) return;
    setConfDeleteBusy(c.id);
    const err = await deleteConference(c.id, `${c.name} · ${c.venue} · ${confDate(c.eventDate)}`);
    setConfDeleteBusy(null);
    if (err) {
      setError(err);
      return;
    }
    setConferences((prev) => prev.filter((x) => x.id !== c.id));
  };

  // Upcoming = not yet ended (a multi-day event stays listed until its end
  // date) — but a conference that still owes bills stays listed until paid
  const upcomingConferences = conferences
    .filter((c) => confEndISO(c) >= todayStr || (confOwing.get(c.id) ?? 0) > 0)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));

  const addMenuItem = (item: MenuItem) =>
    setMenuLines((prev) => {
      const existing = prev.find((line) => line.id === item.id);
      if (existing) {
        return prev.map((line) => line.id === item.id ? { ...line, qty: line.qty + 1 } : line);
      }
      return [...prev, { id: item.id, name: item.name, section: item.section, price: item.price, qty: 1 }];
    });

  const bumpMenuItem = (id: number, delta: number) =>
    setMenuLines((prev) => prev
      .map((line) => line.id === id ? { ...line, qty: line.qty + delta } : line)
      .filter((line) => line.qty > 0));

  // --- Conference detail: bill folio helpers --------------------------------
  const BILL_BUFFET_ID = -101;
  const BILL_CUSTOM_ID = -102;

  const addBillMenuItem = (item: MenuItem) =>
    setBillLines((prev) => {
      const existing = prev.find((line) => line.id === item.id);
      if (existing) {
        return prev.map((line) => line.id === item.id ? { ...line, qty: line.qty + 1 } : line);
      }
      return [...prev, { id: item.id, name: item.name, section: item.section, price: item.price, qty: 1 }];
    });

  const bumpBillLine = (id: number, delta: number) =>
    setBillLines((prev) => prev
      .map((line) => line.id === id ? { ...line, qty: line.qty + delta } : line)
      .filter((line) => line.qty > 0));

  const billBuffetAmount = Number(billBuffetPerPerson);
  const hasBillBuffet = billBuffetPerPerson.trim() !== '' && Number.isFinite(billBuffetAmount) && billBuffetAmount > 0;
  const addBillBuffet = () => {
    if (!hasBillBuffet) return;
    setBillLines((prev) => {
      const i = prev.findIndex((l) => l.id === BILL_BUFFET_ID);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], price: billBuffetAmount };
        return next;
      }
      return [...prev, { id: BILL_BUFFET_ID, name: 'Buffet (per person)', section: 'restaurant', price: billBuffetAmount, qty: 1 }];
    });
    setBillBuffetPerPerson('');
  };

  const billCustomAmount = Number(billCustomPrice);
  const hasBillCustom = billCustomName.trim() !== ''
    && billCustomPrice.trim() !== ''
    && Number.isFinite(billCustomAmount)
    && billCustomAmount > 0;
  const addBillCustom = () => {
    if (!hasBillCustom) return;
    const name = billCustomName.trim();
    const price = billCustomAmount;
    setBillLines((prev) => {
      const i = prev.findIndex((l) => l.id === BILL_CUSTOM_ID);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], name, price };
        return next;
      }
      return [...prev, { id: BILL_CUSTOM_ID, name, section: 'custom', price, qty: 1 }];
    });
    setBillCustomName('');
    setBillCustomPrice('');
  };

  const billTotal = billLines.reduce((s, l) => s + l.qty * l.price, 0);
  const unsettledBills = confBills.filter((b) => !b.settled);
  const outstanding = unsettledBills.reduce((s, b) => s + b.amount, 0);
  // Item names for the settle payment description — same ", "-joined format
  // the creation form produces so Finance attributes lines to this conference
  const outstandingItemTexts = unsettledBills.flatMap((b) =>
    b.items && b.items.length > 0
      ? b.items.map((l) => (l.qty > 1 ? `${l.qty}× ${l.name}` : l.name))
      : [b.description],
  );
  const viewingConferenceLabel = viewingConference
    ? `${viewingConference.name} at ${viewingConference.venue} · ${new Date(viewingConference.eventDate + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
    : '';
  // A conference is closed once its end date has passed — no new bills then
  const conferenceEnded = viewingConference !== null && confEndISO(viewingConference) < todayStr;

  const saveConferenceBill = async () => {
    if (!viewingConference) return;
    if (billTotal <= 0) {
      setBillError('Add at least one item to the bill');
      return;
    }
    setBillBusy('add');
    setBillError(null);
    setBillSaved(null);
    const err = await addConferenceBill({
      conferenceId: viewingConference.id,
      lines: billLines.map((l) => ({
        name: l.name, qty: l.qty, price: l.price,
        kind: l.section === 'custom' ? 'custom' : l.section,
      })),
    });
    setBillBusy(null);
    if (err) {
      setBillError(err);
      return;
    }
    setBillLines([]);
    setBillSaved('Bill added to the conference folio');
    setBillFormOpen(false);
  };

  const settleConference = async () => {
    if (!viewingConference || outstanding <= 0) return;
    setBillBusy('settle');
    setBillError(null);
    setBillSaved(null);
    const res = await settleConferenceBills({
      conferenceId: viewingConference.id,
      conferenceLabel: viewingConferenceLabel,
      guestName: viewingConference.clientName ?? '',
      amount: outstanding,
      method: billMethod,
      invoiceNumber: billInvoiceNumber,
      itemTexts: outstandingItemTexts,
    });
    setBillBusy(null);
    if ('error' in res) {
      setBillError(res.error);
      return;
    }
    setBillInvoiceNumber('');
    setBillSaved(`Payment recorded — ${res.invoice}`);
    onChanged?.();
  };

  const buffetAmount = Number(buffetPerPerson);
  const hasBuffetAmount = buffetPerPerson.trim() !== '' && Number.isFinite(buffetAmount) && buffetAmount > 0;
  const addBuffet = () => {
    if (!hasBuffetAmount) return;
    setMenuLines((prev) => {
      const i = prev.findIndex((l) => l.id === BUFFET_ID);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], price: buffetAmount };
        return next;
      }
      return [...prev, { id: BUFFET_ID, name: 'Buffet (per person)', section: 'restaurant', price: buffetAmount, qty: 1 }];
    });
  };

  // Outside client: cash/card payment recorded immediately (walk-in revenue)
  const payNow = async () => {
    if (includeAccommodation && category === 'event') return;
    if (category === 'event' && !hasConference) {
      setError('Enter a conference amount greater than zero and pick the conference date');
      return;
    }
    if (chargeLines.length === 0 && menuLines.length === 0) {
      setError('Add at least one item first');
      return;
    }
    setBusy('pay');
    setError(null);
    setSaved(null);
    setInvoiceDoc(null);
    const issuedAt = new Date().toISOString();
    const result = await recordWalkinPayment({
      guestName, description: transactionDescription, amount: charged, method, category, invoiceNumber,
    });
    setBusy(null);
    if ('error' in result) {
      setError(result.error);
    } else {
      const confErr = await saveConferenceRow(result.invoice);
      setInvoiceDoc({
        invoice: result.invoice,
        title,
        category,
        client: guestName.trim() || 'Walk-in',
        issuedAt,
        items: invoiceItems,
        notes: category === 'event' ? conferenceNotes.trim() : undefined,
        total: charged,
        method,
        status: 'Paid',
      });
      reset(`Payment recorded — ${guestName.trim() || 'Walk-in'} · ${result.invoice}${confErr ? ' (but the conference calendar entry failed — tell management)' : ''}`);
    }
  };

  // In-house guest: charge the bill to their room (or charge + settle now)
  const chargeRoom = async (settleNow: boolean) => {
    if (!selectedGuest) return;
    if (category === 'event' && !hasConference) {
      setError('Enter a conference amount greater than zero and pick the conference date');
      return;
    }
    if (chargeLines.length === 0 && menuLines.length === 0) {
      setError('Add at least one item first');
      return;
    }
    setBusy('charge');
    setError(null);
    setSaved(null);
    setInvoiceDoc(null);
    const issuedAt = new Date().toISOString();
    let err: string | null = null;
    if (chargeLines.length > 0) {
      err = await addRoomCharge({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        category,
        lines: chargeLines.map((l) => ({ name: l.name, price: l.price, qty: l.qty, kind: category })),
        note: category === 'event' ? conferenceNotes.trim() : undefined,
      });
    }
    for (const section of ['restaurant', 'bar'] as const) {
      if (err) break;
      const sectionLines = menuLines.filter((line) => line.section === section);
      if (sectionLines.length === 0) continue;
      err = await addRoomCharge({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        category: section,
        lines: sectionLines.map((line) => ({
          name: line.name, price: line.price, qty: line.qty, kind: section,
        })),
      });
    }
    // A discount sits on the folio as its own negative line, so the room
    // balance matches what the guest was actually charged
    if (!err && discount > 0) {
      err = await addRoomCharge({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        category,
        lines: [{ name: 'Discount given', price: -discount, qty: 1, kind: category }],
      });
    }
    if (!err && settleNow) {
      const err2 = await recordExtraPayment({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        amount: serviceTotal + menuTotal - discount,
        method,
      });
      if (err2) {
        setBusy(null);
        setError(err2);
        return;
      }
    }
    setBusy(null);
    if (err) setError(err);
    else {
      const confErr = await saveConferenceRow(selectedGuest.invoice);
      setInvoiceDoc({
        invoice: selectedGuest.invoice,
        title,
        category,
        client: selectedGuest.guest,
        room: selectedGuest.room,
        issuedAt,
        items: invoiceItems,
        notes: category === 'event' ? conferenceNotes.trim() : undefined,
        total: serviceTotal + menuTotal - discount,
        method: settleNow ? method : 'Room folio',
        status: settleNow ? 'Paid' : 'Charged to room',
      });
      reset(`K${(serviceTotal + menuTotal - discount).toLocaleString()} ${settleNow ? 'charged and settled' : 'charged'} to ${selectedGuest.room} · ${selectedGuest.invoice}${confErr ? ' (but the conference calendar entry failed — tell management)' : ''}`);
    }
  };

  const bookConferenceWithAccommodation = async () => {
    if (!guestName.trim() || !guestPhone.trim()) {
      setError('Enter the conference client name and contact number');
      return;
    }
    if (!arrival || arrival < todayStr || nights < 1 || selectedRoomEntries.length === 0 || accommodationTotal <= 0) {
      setError(arrival && arrival < todayStr
        ? 'Arrival date cannot be in the past'
        : 'Choose dates and at least one available room');
      return;
    }

    let latestAvailability: VacancyData;
    try {
      latestAvailability = await fetchVacancyData();
      setVacancy(latestAvailability);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check room availability');
      return;
    }
    const roomsAreValid = selectedRooms.length > 0
      && selectedRoomEntries.every(({ room, location }) => roomIsAvailable(room, location.name, latestAvailability));
    if (!roomsAreValid || accommodationTotal <= 0) {
      setError('Choose an arrival date, available room(s), and a valid number of nights');
      return;
    }
    if (!hasConference) {
      setError('Enter a conference amount greater than zero and pick the conference date');
      return;
    }

    setBusy('charge');
    setError(null);
    setSaved(null);
    setInvoiceDoc(null);
    const issuedAt = new Date().toISOString();
    const bookingDetails = {
      guestName: guestName.trim(),
      phone: guestPhone.trim(),
      nights,
      arrival,
      arrivalTime: '14:00',
      amount: String(accommodationTotal),
      method,
      reference: `Conference accommodation · ${title}`,
      invoice: invoiceNumber.trim(),
    };
    const selectedLocationGroups = accommodationLocations
      .map((location) => ({
        location,
        rooms: location.rooms.filter((room) => room.id !== undefined && accommodationRooms.includes(room.id)),
      }))
      .filter((group) => group.rooms.length > 0);
    const result = selectedLocationGroups.length === 1
      ? await createBooking(selectedLocationGroups[0].location.id, {
          ...bookingDetails,
          location: selectedLocationGroups[0].location.name,
          rooms: selectedLocationGroups[0].rooms.map((room) => room.name),
        })
      : await createBookingAcrossLocations(accommodationRooms, bookingDetails);
    if ('error' in result) {
      setBusy(null);
      setError(result.error);
      return;
    }
    fetchVacancyData().then(setVacancy).catch(() => {});

    const roomLabel = selectedRoomEntries
      .map(({ location, room }) => `${location.name} · ${room.name}`)
      .join(', ');
    let chargeError: string | null = null;
    chargeError = await addRoomCharge({
      bookingId: result.booking_id,
      roomLabel,
      guest: guestName.trim(),
      category: 'event',
      lines: chargeLines.map((line) => ({
        name: line.name, qty: line.qty, price: line.price, kind: 'event',
      })),
      note: conferenceNotes.trim(),
    });
    for (const section of ['restaurant', 'bar'] as const) {
      if (chargeError) break;
      const sectionLines = menuLines.filter((line) => line.section === section);
      if (sectionLines.length === 0) continue;
      chargeError = await addRoomCharge({
        bookingId: result.booking_id,
        roomLabel,
        guest: guestName.trim(),
        category: section,
        lines: sectionLines.map((line) => ({
          name: line.name, price: line.price, qty: line.qty, kind: section,
        })),
      });
    }
    if (!chargeError && discount > 0) {
      chargeError = await addRoomCharge({
        bookingId: result.booking_id,
        roomLabel,
        guest: guestName.trim(),
        category: 'event',
        lines: [{ name: 'Discount given', price: -discount, qty: 1, kind: 'event' }],
      });
    }
    if (chargeError) {
      setBusy(null);
      setError(`Room booking ${result.invoice} was created, but a conference or food charge failed: ${chargeError}`);
      onChanged?.();
      return;
    }

    const extraTotal = serviceTotal + menuTotal - discount;
    if (extraTotal > 0) {
      const paymentError = await recordExtraPayment({
        bookingId: result.booking_id,
        roomLabel,
        guest: guestName.trim(),
        amount: extraTotal,
        method,
      });
      if (paymentError) {
        setBusy(null);
        setError(`Room booking ${result.invoice} and its charges were saved, but the extra payment failed: ${paymentError}`);
        onChanged?.();
        return;
      }
    }

    const confErr = await saveConferenceRow(result.invoice);
    setInvoiceDoc({
      invoice: result.invoice,
      title,
      category: 'event',
      client: guestName.trim(),
      room: roomLabel,
      issuedAt,
      items: invoiceItems,
      notes: conferenceNotes.trim(),
      total: charged,
      method,
      status: 'Paid',
    });
    setBusy(null);
    reset(`Conference package booked · ${result.invoice}${confErr ? ' (but the conference calendar entry failed — tell management)' : ''}`);
    fetchVacancyData().then(setVacancy).catch(() => {});
  };

  // Add Event / conference detail are full-screen pages: they cover the whole
  // viewport and centre a readable column instead of stretching edge to edge
  const eventPageOpen = category === 'event' && (eventFormOpen || viewingConference !== null);

  return (
    <>
    <div className={`${eventPageOpen ? 'fixed inset-0 z-40 overflow-y-auto bg-bark-soft' : ''} transition-colors duration-300`}>
    <div className={eventPageOpen
      ? 'mx-auto flex min-h-full w-full max-w-4xl flex-col gap-4 px-4 py-6'
      : 'grid grid-cols-1 gap-4'}>
      {/* Record a payment — the events desk shows it only via Add Event;
          the conference detail page replaces it while viewing */}
      {category === 'event' && (!eventFormOpen || viewingConference) ? null : (
      <DeskFormShell modal={category === 'activity'} open={saleFormOpen} onClose={() => setSaleFormOpen(false)} title={title}>
      <>
      {category === 'event' && (
        <button
          type="button"
          onClick={() => closeEventPage(() => setEventFormOpen(false))}
          className="w-fit rounded-lg px-3 py-1.5 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
        >
          ← Back to conferences
        </button>
      )}
      <section className={`flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4 ${
        pageClosing ? 'animate-out fade-out slide-out-to-bottom-2 duration-150' : 'animate-in fade-in slide-in-from-bottom-4 duration-200'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">{title}</h3>
          <button
            type="button"
            onClick={() => reset('')}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
          >
            Clear
          </button>
        </div>

        {category === 'activity' ? (
          <div className="flex flex-col gap-1 rounded-xl border border-sand-line">
            <div className="bg-bark-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-bark">
              Pick activities
            </div>
            <div>
              {loading ? (
                <div className="flex items-center justify-center py-6">
                  <span className="inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
                </div>
              ) : active.length === 0 ? (
                <p className="py-6 text-center text-sm text-bark-muted">
                  Nothing yet — management adds activities in the Prices tab
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1 p-1 sm:grid-cols-3">
                  {active.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => addLine(s)}
                      className="flex items-center justify-between gap-2 rounded-lg border border-sand-line px-2.5 py-2 text-left text-sm hover:bg-sand"
                    >
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      <span className="shrink-0 text-xs text-bark-muted">K{s.price.toLocaleString()}</span>
                      <span className="shrink-0 rounded-md bg-ochre px-1.5 py-0.5 text-xs font-semibold text-sand-card">+</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <section className="flex flex-col gap-3 rounded-xl border border-sand-line bg-sand p-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Conference venue</p>
              <div role="group" aria-label="Conference venue" className="mt-2 grid grid-cols-3 gap-2">
                {CONFERENCE_VENUES.map((venue) => (
                  <button
                    key={venue}
                    type="button"
                    aria-pressed={conferenceVenue === venue}
                    onClick={() => setConferenceVenue(venue)}
                    className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${
                      conferenceVenue === venue ? 'bg-bark-deep text-sand-card' : 'bg-bark-soft text-bark hover:bg-bark-off'
                    }`}
                  >
                    {venue}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Conference name
                <input
                  className={FIELD}
                  placeholder="e.g. ABC Ltd board meeting"
                  maxLength={120}
                  value={conferenceName}
                  onChange={(e) => setConferenceName(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Conference date
                <input
                  className={FIELD}
                  type="date"
                  value={conferenceDate}
                  onChange={(e) => setConferenceDate(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                End date <span className="font-normal text-bark-muted">(optional)</span>
                <input
                  className={FIELD}
                  type="date"
                  min={conferenceDate}
                  value={conferenceEndDate}
                  onChange={(e) => setConferenceEndDate(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Conference amount (K)
                <input
                  className={FIELD}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  placeholder="Enter conference amount"
                  value={conferenceAmount}
                  onChange={(e) => setConferenceAmount(e.target.value)}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
              Quick notes
              <textarea
                className={`${FIELD} min-h-20 resize-y py-2`}
                placeholder={'Add a few notes, one per line (e.g. projector, tea break, seating)'}
                maxLength={500}
                value={conferenceNotes}
                onChange={(e) => setConferenceNotes(e.target.value)}
              />
            </label>
          </section>
        )}

        {category === 'event' && hasConference ? (
          <section className="flex flex-col gap-2 rounded-xl border border-ochre/40 bg-sand p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">{conferenceLabel}</p>
                <h4 className="truncate text-sm font-semibold">K{numericConferenceAmount.toLocaleString()}</h4>
              </div>
              <span className="shrink-0 text-xs font-semibold text-bark-muted">Manual amount</span>
            </div>

            <button
              type="button"
              aria-expanded={menuPickerOpen}
              onClick={() => setMenuPickerOpen((open) => !open)}
              className="flex min-h-10 items-center justify-between rounded-lg border border-sand-line bg-sand-card px-3 text-left text-sm font-semibold text-bark"
            >
              <span>Attach food & drinks{menuLines.length ? ` · ${menuLines.length} selected` : ''}</span>
              <span>{menuPickerOpen ? '−' : '+'}</span>
            </button>
            {(menuPickerOpen || menuLines.length > 0) && (
              <div className="flex flex-col gap-2 xl:grid xl:grid-cols-3 xl:items-start">
                {menuPickerOpen && (
                  <div className={`flex flex-col gap-2 xl:grid xl:grid-cols-2 ${
                    menuLines.length > 0 ? 'xl:col-span-2' : 'xl:col-span-3'
                  }`}>
                    <div className="flex gap-2 xl:hidden">
                      {(['restaurant', 'bar'] as const).map((section) => (
                        <button
                          key={section}
                          type="button"
                          aria-expanded={openMenuSection === section}
                          onClick={() => setOpenMenuSection((open) => open === section ? null : section)}
                          className={`min-h-9 flex-1 rounded-lg px-3 text-xs font-semibold ${
                            openMenuSection === section ? 'bg-bark-deep text-sand-card' : 'bg-bark-soft text-bark'
                          }`}
                        >
                          {section === 'restaurant' ? 'Restaurant menu' : 'Bar menu'}
                        </button>
                      ))}
                    </div>
                    {(['restaurant', 'bar'] as const).map((section) => {
                      const query = menuSearch[section].trim().toLowerCase();
                      const sectionItems = menuItems.filter(
                        (item) => item.active && item.section === section
                          && (query === '' || item.name.toLowerCase().includes(query)),
                      );
                      return (
                        <div key={section} className={openMenuSection === section ? 'block' : 'hidden xl:block'}>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <p className="hidden text-[11px] font-semibold uppercase tracking-wide text-bark-muted xl:block">
                              {section === 'restaurant' ? 'Restaurant menu' : 'Bar menu'}
                            </p>
                            <input
                              className={`${FIELD} min-h-8 flex-1 text-xs xl:max-w-40`}
                              type="search"
                              placeholder={`Search ${section === 'restaurant' ? 'restaurant' : 'bar'} items…`}
                              value={menuSearch[section]}
                              onChange={(e) => setMenuSearch((prev) => ({ ...prev, [section]: e.target.value }))}
                            />
                          </div>
                          <div className="max-h-40 overflow-y-auto rounded-lg border border-sand-line bg-sand-card">
                            {sectionItems.length === 0 ? (
                              <p className="px-3 py-3 text-xs text-bark-muted">
                                {query === '' ? 'No active items in this menu.' : 'No items match your search.'}
                              </p>
                            ) : (
                              sectionItems.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => addMenuItem(item)}
                                  className="flex w-full items-center justify-between gap-3 border-b border-sand-line px-3 py-2 text-left text-sm last:border-0 hover:bg-sand"
                                >
                                  <span>{item.name}</span>
                                  <span className="font-medium text-bark-muted">K{item.price.toLocaleString()} +</span>
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap items-center gap-2 xl:col-span-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Buffet</span>
                      <input
                        className={`${FIELD} min-h-8 flex-1 text-xs sm:max-w-44`}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        placeholder="Amount per person (K)"
                        value={buffetPerPerson}
                        onChange={(e) => setBuffetPerPerson(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={addBuffet}
                        disabled={!hasBuffetAmount}
                        className="min-h-8 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
                      >
                        Add buffet
                      </button>
                    </div>
                  </div>
                )}
                {menuLines.length > 0 && (
                  <details open className={`rounded-lg border border-sand-line bg-sand-card ${
                    menuPickerOpen ? '' : 'xl:col-span-3'
                  }`}>
                    <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-bark">
                      Review {menuLines.length} attached food/drink item{menuLines.length === 1 ? '' : 's'} · K{menuTotal.toLocaleString()}
                    </summary>
                    <div className="flex flex-col gap-1 border-t border-sand-line px-3 py-2">
                      {menuLines.map((line) => (
                        <div key={line.id} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">{line.name}</span>
                          <button type="button" onClick={() => bumpMenuItem(line.id, -1)} className="h-7 w-7 rounded-lg bg-bark-soft font-bold text-bark">−</button>
                          <span className="w-6 text-center font-semibold">{line.qty}</span>
                          <button type="button" onClick={() => bumpMenuItem(line.id, 1)} className="h-7 w-7 rounded-lg bg-bark-soft font-bold text-bark">+</button>
                          <span className="w-16 text-right font-semibold">K{(line.qty * line.price).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </section>
        ) : category === 'event' ? (
          <p className="rounded-xl bg-bark-soft px-3 py-2 text-xs text-bark-muted">
            Enter a conference amount to add catering or accommodation.
          </p>
        ) : null}

        {category === 'event' && hasConference && (
          <button
            type="button"
            aria-expanded={accommodationPanelOpen}
            onClick={() => {
              const open = !accommodationPanelOpen;
              setAccommodationPanelOpen(open);
              setIncludeAccommodation(open);
              if (!open) setAccommodationRooms([]);
            }}
            className="flex min-h-10 items-center justify-between rounded-xl border border-sand-line px-3 text-left text-sm font-semibold text-bark"
          >
            <span>
              {accommodationPanelOpen
                ? 'Hide accommodation'
                : `Add accommodation${accommodationRooms.length ? ` · ${accommodationRooms.length} room(s)` : ''}`}
            </span>
            <span>{accommodationPanelOpen ? '−' : '+'}</span>
          </button>
        )}
        {category === 'event' && hasConference && accommodationPanelOpen && includeAccommodation && (
          <div className="flex flex-col gap-3 rounded-xl border border-ochre/40 bg-sand p-3">
            <p className="text-xs text-bark-muted">
              This reserves rooms on Reception’s booking grid. The accommodation amount is recorded with the conference package.
            </p>
            <input
              className={FIELD}
              placeholder="Lead guest phone / WhatsApp"
              inputMode="tel"
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Arrival
                <input
                  className={FIELD}
                  type="date"
                  min={todayStr}
                  value={arrival}
                  onChange={(e) => {
                    setArrival(e.target.value);
                    setAccommodationRooms([]);
                    setError(null);
                  }}
                />
                {arrival !== '' && arrival < todayStr && (
                  <span className="text-[11px] font-semibold text-red-600">Arrival date cannot be in the past</span>
                )}
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Nights
                <input
                  className={FIELD}
                  type="number"
                  min={1}
                  step={1}
                  value={nights}
                  onChange={(e) => {
                    setNights(Number(e.target.value));
                    setAccommodationRooms([]);
                    setError(null);
                  }}
                />
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-bark-muted">
                Select available rooms from either lodge
              </p>
              {!arrival || nights < 1 ? (
                <p className="rounded-lg bg-bark-soft px-3 py-2 text-xs text-bark-muted">
                  Choose arrival and nights to check room availability.
                </p>
              ) : !vacancy ? (
                <p className="rounded-lg bg-bark-soft px-3 py-2 text-xs text-bark-muted">
                  Checking room availability…
                </p>
              ) : accommodationLocations.length === 0 ? (
                <p className="rounded-lg bg-bark-soft px-3 py-2 text-xs text-bark-muted">
                  No lodge rooms were found.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {availableRoomsByLocation.map((location) => {
                    const selectedCount = location.rooms.filter(
                      (room) => room.id !== undefined && accommodationRooms.includes(room.id),
                    ).length;
                    return (
                      <section key={location.id} className="rounded-xl border border-sand-line bg-sand-card p-3">
                        <h4 className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
                          <span>{location.name}</span>
                          <span className="text-xs font-medium text-bark-muted">
                            {selectedCount ? `${selectedCount} selected` : ''}
                          </span>
                        </h4>
                        {location.availableRooms.length === 0 ? (
                          <p className="text-xs text-bark-muted">No rooms available for these dates.</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {location.availableRooms.map((room) => {
                              const selected = room.id !== undefined && accommodationRooms.includes(room.id);
                              return (
                                <button
                                  key={room.id}
                                  type="button"
                                  onClick={() => {
                                    if (room.id === undefined) return;
                                    setAccommodationRooms((current) => selected
                                      ? current.filter((id) => id !== room.id)
                                      : [...current, room.id!]);
                                  }}
                                  className={`min-h-10 rounded-lg px-3 text-xs font-semibold ${
                                    selected
                                      ? 'bg-bark-deep text-sand-card'
                                      : 'border border-bark-field bg-sand-card text-bark hover:bg-bark-soft'
                                  }`}
                                >
                                  {room.name} · K{(room.rate ?? 0).toLocaleString()}/night
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
            <p className="text-right text-sm font-semibold">
              Accommodation: K{accommodationTotal.toLocaleString()}
            </p>
          </div>
        )}

        {/* Lines + total */}
        <div className="flex flex-col gap-1 rounded-xl border border-sand-line p-3">
          {chargeLines.length === 0 ? (
            <p className="py-1 text-center text-sm text-bark-muted">No items yet</p>
          ) : (
            <div className="grid grid-cols-1 gap-1 lg:grid-cols-2">
              {chargeLines.map((l) => (
                <div key={l.id} className="flex items-center gap-2 rounded-lg border border-sand-line px-2 py-1 text-sm">
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  {category === 'activity' && (
                    <button type="button" onClick={() => bump(l.id, -1)} className="h-7 w-7 rounded-lg bg-bark-soft text-sm font-bold text-bark">−</button>
                  )}
                  <span className="w-6 text-center font-semibold">{l.qty}</span>
                  {category === 'activity' && (
                    <button type="button" onClick={() => bump(l.id, 1)} className="h-7 w-7 rounded-lg bg-bark-soft text-sm font-bold text-bark">+</button>
                  )}
                  <span className="w-16 text-right font-semibold">K{(l.qty * l.price).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-1 flex items-center justify-between border-t border-sand-line pt-2 text-sm">
            <span className="font-semibold text-bark-muted">Total</span>
            <span className="text-sm font-semibold">K{total.toLocaleString()}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-bark-muted">Amount charged</span>
            <input
              className="min-h-9 w-28 rounded-lg border border-bark-field bg-sand-card px-2 text-right text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre"
              placeholder={`K${total.toLocaleString()}`}
              inputMode="numeric"
              disabled={total <= 0}
              value={chargedInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d.]/g, '');
                if (raw === '') {
                  setChargedInput('');
                  return;
                }
                // Never charge above the original total — clamp to full price
                const n = Number(raw);
                if (Number.isFinite(n) && n > total) {
                  setChargedInput(String(total));
                  return;
                }
                setChargedInput(raw);
              }}
            />
          </div>
          {discount > 0 && (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-bark-muted">Discount given</span>
                <span className="font-semibold text-green-600">−K{discount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between border-t border-sand-line pt-1 text-sm">
                <span className="font-semibold text-bark-muted">Final charge</span>
                <span className="font-semibold">K{charged.toLocaleString()}</span>
              </div>
            </>
          )}
        </div>

        {/* Client: outside (pay now) or in-house guest (room) — activities only;
            conferences are always paid directly by the conference client */}
        {category === 'activity' && (
        <div className="flex w-fit rounded-xl bg-bark-soft p-0.5">
          <button
            type="button"
            onClick={() => setClient('outside')}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              client === 'outside' ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
            }`}
          >
            Outside client
          </button>
          <button
            type="button"
            onClick={() => {
              setClient('inhouse');
              setIncludeAccommodation(false);
              setAccommodationPanelOpen(false);
              setAccommodationRooms([]);
            }}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              client === 'inhouse' ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
            }`}
          >
            In-house guest
          </button>
        </div>
        )}

        {isOutside ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-3 lg:items-end">
              <input
                className={FIELD}
                placeholder={category === 'event' ? 'Conference client / lead guest…' : 'Client name (e.g. Mr Banda, ABC Ltd)…'}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
              <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                Invoice number
                <input
                  className={FIELD}
                  placeholder={category === 'activity' ? 'e.g. ACT-20261127-001 (blank = auto)' : 'e.g. EVT-20261127-001 (blank = auto)'}
                  value={invoiceNumber}
                  maxLength={80}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </label>
              <select className={FIELD} value={method} onChange={(e) => setMethod(e.target.value)}>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              <select
                className={FIELD}
                value={guestKey}
                onChange={(e) => setGuestKey(e.target.value)}
              >
                <option value="">Pick a room…</option>
                {inHouse.map((g) => (
                  <option key={`${g.bookingId}-${g.roomId}`} value={`${g.bookingId}:${g.roomId}`}>
                    {g.room} · {g.guest}
                    {g.balance > 0 ? ` (owes K${g.balance.toLocaleString()})` : ''}
                  </option>
                ))}
              </select>
              <select className={FIELD} value={method} onChange={(e) => setMethod(e.target.value)}>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            {selectedGuest && (
              <p className="rounded-xl bg-bark-soft px-3 py-2 text-xs text-bark-muted">
                Room charge uses folio invoice <span className="font-semibold text-bark">{selectedGuest.invoice}</span>
              </p>
            )}
          </div>
        )}

        {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}
        {saved && <p className="rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">{saved}</p>}

        {isOutside ? (
          <div className="relative flex justify-center">
            <button
              type="button"
              onClick={includeAccommodation && category === 'event' ? bookConferenceWithAccommodation : payNow}
              disabled={busy !== null || chargeLines.length === 0}
              className="flex min-h-11 w-full max-w-md items-center justify-center gap-2 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? SPINNER : null}
              {includeAccommodation && category === 'event'
                ? `Reserve rooms & record package — K${charged.toLocaleString()}`
                : `Record payment — K${charged.toLocaleString()}`}
            </button>
            <button
              type="button"
              onClick={() => setSummaryOpen(true)}
              disabled={chargeLines.length === 0 && menuLines.length === 0}
              className="absolute right-0 top-1/2 -translate-y-1/2 rounded-lg px-3 py-2 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark disabled:opacity-50"
            >
              View summary
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => chargeRoom(false)}
              disabled={busy !== null || (chargeLines.length === 0 && menuLines.length === 0) || !selectedGuest}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-bark-deep px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              {busy === 'charge' ? SPINNER : null}
              Charge to room
            </button>
            <button
              type="button"
              onClick={() => chargeRoom(true)}
              disabled={busy !== null || (chargeLines.length === 0 && menuLines.length === 0) || !selectedGuest}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              Paid now ({method})
            </button>
          </div>
        )}
      </section>
      </>
      </DeskFormShell>
      )}

      {/* Payment confirmation on the landing views too — the in-form banner
          unmounts as soon as the desk closes its form */}
      {!saleFormOpen && !eventFormOpen && saved && (
        <p className="rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">{saved}</p>
      )}

      {/* Activities desk landing: today's sales plus the "+ New sale" button
          that opens the form modal wrapped above */}
      {category === 'activity' && (
        <ActivitySalesList onNewSale={() => setSaleFormOpen(true)} />
      )}

      {/* Conference detail — read-only event info plus its bill folio */}
      {category === 'event' && viewingConference && (
        <section className={`flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4 ${
          pageClosing ? 'animate-out fade-out slide-out-to-bottom-2 duration-150' : 'animate-in fade-in slide-in-from-bottom-4 duration-200'
        }`}>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={closeConferenceDetail}
              className="w-fit rounded-lg px-3 py-1.5 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
            >
              ← {detailFromFocus ? 'Back' : 'Back to conferences'}
            </button>
            <button
              type="button"
              onClick={() => { resetBillDraft(); }}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
            >
              Clear bill
            </button>
          </div>

          {/* Event details — fixed at creation, view only */}
          <div className="rounded-xl border border-sand-line bg-sand p-3">
            <h3 className="text-lg font-semibold text-bark">{viewingConference.name}</h3>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Venue</dt>
                <dd className="font-medium text-bark">{viewingConference.venue}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Date</dt>
                <dd className="font-medium text-bark">
                  {confDate(viewingConference.eventDate)}
                  {viewingConference.endDate && viewingConference.endDate !== viewingConference.eventDate
                    ? ` – ${confDate(viewingConference.endDate)}`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Client</dt>
                <dd className="font-medium text-bark">{viewingConference.clientName || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Conference fee</dt>
                <dd className="font-medium text-bark">
                  {viewingConference.amount !== undefined ? `K${viewingConference.amount.toLocaleString()}` : '—'}
                  <span className="ml-1 text-xs font-normal text-bark-muted">(paid)</span>
                </dd>
              </div>
              {viewingConference.invoice && (
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Invoice</dt>
                  <dd className="font-medium text-bark">{viewingConference.invoice}</dd>
                </div>
              )}
            </dl>
            {viewingConference.notes && (
              <p className="mt-2 whitespace-pre-line border-t border-sand-line pt-2 text-xs text-bark-muted">
                {viewingConference.notes}
              </p>
            )}
          </div>

          {/* Bill folio — bills added here stay unpaid until settled together */}
          <div className="flex flex-col gap-2 rounded-xl border border-sand-line p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">
                Bills{confBills.length > 0 ? ` · ${confBills.length}` : ''}
              </p>
              {outstanding > 0 && (
                <p className="text-sm font-semibold text-bark">
                  Outstanding · K{outstanding.toLocaleString()}
                </p>
              )}
            </div>
            {confBills.length === 0 ? (
              <p className="py-2 text-sm text-bark-muted">No bills added yet.</p>
            ) : (
              <div className="flex flex-col divide-y divide-sand-line rounded-lg border border-sand-line">
                {confBills.map((b) => (
                  <div key={b.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-bark">{b.description}</p>
                      <p className="truncate text-xs text-bark-muted">
                        {new Date(b.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        {b.settled && b.paymentInvoice ? ` · paid · ${b.paymentInvoice}` : ' · unpaid'}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-semibold ${b.settled ? 'text-bark-muted' : 'text-bark'}`}>
                      K{b.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add a bill — menu items, buffet, or a custom charge. Closed
              conferences (end date passed) take no more bills. */}
          {conferenceEnded ? (
            <p className="rounded-xl bg-bark-soft px-3 py-2 text-xs text-bark-muted">
              This conference has ended — no more bills can be added.
              {outstanding > 0 ? ' Settle the outstanding bills below.' : ''}
            </p>
          ) : !billFormOpen ? (
          <button
            type="button"
            onClick={() => setBillFormOpen(true)}
            className="min-h-10 w-full rounded-xl border border-dashed border-ochre/50 text-sm font-semibold text-ochre-ink transition-colors hover:bg-ochre-chip/40"
          >
            + Add a bill
          </button>
          ) : (
          <div className="flex flex-col gap-2 rounded-xl border border-ochre/40 bg-sand p-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Add a bill</p>
              <button
                type="button"
                onClick={() => setBillFormOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
              >
                Done
              </button>
            </div>
            <div className="flex gap-2">
              {(['restaurant', 'bar'] as const).map((section) => (
                <button
                  key={section}
                  type="button"
                  onClick={() => setBillSection(section)}
                  className={`min-h-9 flex-1 rounded-lg px-3 text-xs font-semibold ${
                    billSection === section ? 'bg-bark-deep text-sand-card' : 'bg-bark-soft text-bark'
                  }`}
                >
                  {section === 'restaurant' ? 'Restaurant menu' : 'Bar menu'}
                </button>
              ))}
            </div>
            <div className="max-h-44 overflow-y-auto rounded-lg border border-sand-line bg-sand-card">
              {menuItems.filter((item) => item.active && item.section === billSection).length === 0 ? (
                <p className="px-3 py-3 text-xs text-bark-muted">No active items in this menu.</p>
              ) : (
                menuItems
                  .filter((item) => item.active && item.section === billSection)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addBillMenuItem(item)}
                      className="flex w-full items-center justify-between gap-3 border-b border-sand-line px-3 py-2 text-left text-sm last:border-0 hover:bg-sand"
                    >
                      <span>{item.name}</span>
                      <span className="font-medium text-bark-muted">K{item.price.toLocaleString()} +</span>
                    </button>
                  ))
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Buffet</span>
              <input
                className={`${FIELD} min-h-8 flex-1 text-xs sm:max-w-44`}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="Amount per person (K)"
                value={billBuffetPerPerson}
                onChange={(e) => setBillBuffetPerPerson(e.target.value)}
              />
              <button
                type="button"
                onClick={addBillBuffet}
                disabled={!hasBillBuffet}
                className="min-h-8 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
              >
                Add buffet
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Other</span>
              <input
                className={`${FIELD} min-h-8 flex-1 text-xs sm:max-w-48`}
                placeholder="Item name (e.g. projector hire)"
                maxLength={120}
                value={billCustomName}
                onChange={(e) => setBillCustomName(e.target.value)}
              />
              <input
                className={`${FIELD} min-h-8 w-28 text-xs`}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="K"
                value={billCustomPrice}
                onChange={(e) => setBillCustomPrice(e.target.value)}
              />
              <button
                type="button"
                onClick={addBillCustom}
                disabled={!hasBillCustom}
                className="min-h-8 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
              >
                Add
              </button>
            </div>

            {billLines.length > 0 && (
              <div className="flex flex-col gap-1 rounded-lg border border-sand-line bg-sand-card px-3 py-2">
                {billLines.map((line) => (
                  <div key={line.id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{line.name}</span>
                    <button type="button" onClick={() => bumpBillLine(line.id, -1)} className="h-7 w-7 rounded-lg bg-bark-soft font-bold text-bark">−</button>
                    <span className="w-6 text-center font-semibold">{line.qty}</span>
                    <button type="button" onClick={() => bumpBillLine(line.id, 1)} className="h-7 w-7 rounded-lg bg-bark-soft font-bold text-bark">+</button>
                    <span className="w-16 text-right font-semibold">K{(line.qty * line.price).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={saveConferenceBill}
              disabled={billBusy !== null || billTotal <= 0}
              className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              {billBusy === 'add' ? SPINNER : null}
              Add bill — K{billTotal.toLocaleString()}
            </button>
          </div>
          )}

          {/* Settle — one payment clears every unpaid bill on the folio */}
          {outstanding > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-sand-line p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">
                Settle bills · K{outstanding.toLocaleString()}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  className={FIELD}
                  placeholder="Client / lead guest…"
                  value={viewingConference.clientName ?? ''}
                  readOnly
                />
                <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
                  Invoice number
                  <input
                    className={FIELD}
                    placeholder="e.g. EVT-20261203-001 (blank = auto)"
                    value={billInvoiceNumber}
                    maxLength={80}
                    onChange={(e) => setBillInvoiceNumber(e.target.value)}
                  />
                </label>
                <select className={FIELD} value={billMethod} onChange={(e) => setBillMethod(e.target.value)}>
                  {METHODS.map((m) => <option key={m}>{m}</option>)}
                </select>
              </div>
              <button
                type="button"
                onClick={settleConference}
                disabled={billBusy !== null}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-bark-deep px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
              >
                {billBusy === 'settle' ? SPINNER : null}
                Record payment — K{outstanding.toLocaleString()}
              </button>
            </div>
          )}

          {billError && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{billError}</p>}
          {billSaved && <p className="rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">{billSaved}</p>}
        </section>
      )}

      {/* Upcoming conferences — the calendar entries saved from this desk */}
      {category === 'event' && !eventFormOpen && !viewingConference && (
        <section className="flex flex-col gap-2 rounded-2xl border border-sand-line bg-sand-card p-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-bark-muted">
              Upcoming conferences{upcomingConferences.length > 0 ? ` · ${upcomingConferences.length}` : ''}
            </h3>
            <button
              type="button"
              onClick={() => setEventFormOpen(true)}
              className="min-h-9 rounded-lg bg-ochre px-3.5 text-xs font-semibold text-sand-card hover:bg-primary/90"
            >
              Add Event
            </button>
          </div>
          {upcomingConferences.length === 0 ? (
            <p className="py-3 text-sm text-bark-muted">No upcoming conferences — tap Add Event to record one.</p>
          ) : (
            <div className="flex flex-col divide-y divide-sand-line rounded-xl border border-sand-line">
              {upcomingConferences.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{c.name}</p>
                    <p className="truncate text-xs text-bark-muted">
                      {confDate(c.eventDate)}
                      {c.endDate && c.endDate !== c.eventDate ? ` – ${confDate(c.endDate)}` : ''}
                      {` · ${c.venue}`}
                      {c.clientName ? ` · ${c.clientName}` : ''}
                      {c.invoice ? ` · ${c.invoice}` : ''}
                    </p>
                  </div>
                  {c.amount !== undefined && (
                    <span className="shrink-0 text-sm font-semibold">K{c.amount.toLocaleString()}</span>
                  )}
                  {(confOwing.get(c.id) ?? 0) > 0 && (
                    <span className="shrink-0 rounded-full bg-brick-chip px-2 py-0.5 text-[11px] font-semibold text-brick-ink">
                      owes K{confOwing.get(c.id)!.toLocaleString()}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openConferenceDetail(c)}
                    className="min-h-9 shrink-0 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card hover:bg-primary/90"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => removeConference(c)}
                    disabled={confDeleteBusy !== null}
                    className="min-h-9 shrink-0 rounded-lg bg-bark-soft px-3 text-xs font-semibold text-bark hover:bg-bark-off disabled:opacity-50"
                  >
                    {confDeleteBusy === c.id ? SPINNER : 'Remove'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

    </div>
    </div>
    {summaryOpen && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} summary`}
        onClick={() => setSummaryOpen(false)}
      >
        <div
          className="flex max-h-[85vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-2xl bg-sand-card p-4 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{title} — summary</h3>
            <button
              type="button"
              onClick={() => setSummaryOpen(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
            >
              Close
            </button>
          </div>

          {category === 'event' && hasConference && (
            <div className="rounded-xl border border-ochre/40 bg-sand p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Conference</p>
              <p className="mt-1 text-sm font-semibold">{conferenceLabel} · K{numericConferenceAmount.toLocaleString()}</p>
              {conferenceNotes.trim() && (
                <p className="mt-1 whitespace-pre-line text-xs text-bark-muted">{conferenceNotes.trim()}</p>
              )}
            </div>
          )}

          {includeAccommodation && selectedRoomEntries.length > 0 && (
            <div className="rounded-xl border border-sand-line p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Accommodation</p>
              <p className="mt-1 text-sm">{arrival} · {nights} night{nights === 1 ? '' : 's'}</p>
              <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                {selectedRoomEntries.map(({ location, room }) => (
                  <li key={room.id} className="flex justify-between gap-2">
                    <span>{location.name} · Room {room.name}</span>
                    <span className="shrink-0 font-semibold">K{((room.rate ?? 0) * nights).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-sand-line p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Items</p>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {invoiceItems.map((l, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="min-w-0 flex-1">{l.qty > 1 ? `${l.qty}× ` : ''}{l.name}</span>
                  <span className={`shrink-0 font-semibold ${l.price < 0 ? 'text-green-600' : ''}`}>
                    {l.price < 0 ? '−' : ''}K{Math.abs(l.qty * l.price).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-col gap-1 border-t border-sand-line pt-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-bark-muted">Total</span>
                <span className="font-semibold">K{total.toLocaleString()}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="text-bark-muted">Discount given</span>
                  <span className="font-semibold text-green-600">−K{discount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="font-semibold">Amount charged</span>
                <span className="font-semibold">K{charged.toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-sand-line p-3 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-bark-muted">Client</p>
            <p className="mt-1">
              {isOutside ? (guestName.trim() || 'Walk-in') : `${selectedGuest?.guest ?? '—'} · ${selectedGuest?.room ?? ''}`}
            </p>
            <p className="text-xs text-bark-muted">
              {isOutside
                ? `${invoiceNumber.trim() ? `Invoice ${invoiceNumber.trim()} · ` : ''}Payment: ${method}${guestPhone.trim() ? ` · ${guestPhone.trim()}` : ''}`
                : 'Charge to room folio'}
            </p>
          </div>
        </div>
      </div>
    )}
    {invoiceDoc && (
      <ServiceInvoiceModal invoice={invoiceDoc} onClose={() => setInvoiceDoc(null)} />
    )}
    </>
  );
}

// The sale form renders inline on the events desk, but on the activities
// desk it lives in a modal opened by "+ New sale" — the tab itself stays a
// clean "sold today" list. z-40 keeps the summary/invoice modals (z-50) on top.
function DeskFormShell({ modal, open, onClose, title, children }: {
  modal: boolean;
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  if (!modal) return <>{children}</>;
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-bark-soft/80 p-4 sm:p-6 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="mx-auto w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-sand-card px-3 py-1.5 text-xs font-semibold text-bark shadow-sm hover:bg-bark-soft"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

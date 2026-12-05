import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addRoomCharge, fetchMenuItems, recordExtraPayment, recordWalkinPayment, seedTestBarMenu,
} from '../lib/data';
import type { InHouseGuest, MenuItem, ServiceInvoice } from '../lib/staffTypes';
import ServiceInvoiceModal from './ServiceInvoiceModal';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';
const METHODS = ['Cash', 'Mobile money', 'Bank transfer'];

interface Props {
  inHouse: InHouseGuest[];
  title?: string;
  sections?: ('bar' | 'restaurant')[];
  showCustomerName?: boolean;
  onChanged?: () => void;
}

type SaleLine = Pick<MenuItem, 'id' | 'name' | 'section' | 'price'> & { qty: number };

export default function ReceptionSalesPanel({
  inHouse,
  title = 'Reception point of sale',
  sections = ['bar', 'restaurant'],
  showCustomerName = true,
  onChanged,
}: Props) {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<'bar' | 'restaurant'>(sections[0] ?? 'bar');
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [clientType, setClientType] = useState<'walk-in' | 'in-house'>('walk-in');
  const [clientName, setClientName] = useState('');
  const [guestKey, setGuestKey] = useState('');
  const [method, setMethod] = useState(METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [invoiceDoc, setInvoiceDoc] = useState<ServiceInvoice | null>(null);

  const load = useCallback(() => {
    fetchMenuItems()
      .then(setItems)
      .catch((e) => setError(e.message ?? 'Could not load the menu'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const activeItems = useMemo(
    () => items.filter((item) => item.active && sections.includes(item.section) && item.section === section),
    [items, section, sections],
  );
  const total = lines.reduce((sum, line) => sum + line.qty * line.price, 0);
  const selectedGuest = inHouse.find((guest) => `${guest.bookingId}:${guest.roomId}` === guestKey);
  const invoiceItems = lines.map(({ name, qty, price, section: lineSection }) => ({
    name: `${lineSection === 'bar' ? 'Bar' : 'Restaurant'} · ${name}`,
    qty,
    price,
  }));
  const description = lines
    .map((line) => `${line.qty}× ${line.name} (${line.section})`)
    .join(', ');

  const addItem = (item: MenuItem) =>
    setLines((current) => {
      const found = current.find((line) => line.id === item.id);
      if (found) return current.map((line) => line.id === item.id ? { ...line, qty: line.qty + 1 } : line);
      return [...current, { id: item.id, name: item.name, section: item.section, price: item.price, qty: 1 }];
    });

  const changeQty = (id: number, change: number) =>
    setLines((current) => current
      .map((line) => line.id === id ? { ...line, qty: line.qty + change } : line)
      .filter((line) => line.qty > 0));

  const reset = (message: string) => {
    setLines([]);
    setClientName('');
    setGuestKey('');
    setSaved(message);
    onChanged?.();
  };

  const loadTestPrices = async () => {
    setSeeding(true);
    setError(null);
    const err = await seedTestBarMenu();
    setSeeding(false);
    if (err) setError(err);
    else {
      setSaved('Sample beverages are ready. Existing menu prices were left unchanged.');
      load();
    }
  };

  const settleWalkIn = async () => {
    if (lines.length === 0 || total <= 0) {
      setError('Add at least one menu item first');
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    const issuedAt = new Date().toISOString();
    const result = await recordWalkinPayment({
      guestName: clientName,
      description,
      amount: total,
      method,
      category: 'sale',
    });
    setBusy(false);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setInvoiceDoc({
      invoice: result.invoice,
      title: 'Reception Sale',
      category: 'sale',
      client: clientName.trim() || 'Walk-in',
      issuedAt,
      items: invoiceItems,
      total,
      method,
      status: 'Paid',
    });
    reset(`Sale recorded · ${result.invoice}`);
  };

  const settleInHouse = async (payNow: boolean) => {
    if (!selectedGuest || lines.length === 0 || total <= 0) {
      setError('Choose an in-house guest and add at least one menu item');
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    const issuedAt = new Date().toISOString();
    for (const itemSection of ['restaurant', 'bar'] as const) {
      const sectionLines = lines.filter((line) => line.section === itemSection);
      if (sectionLines.length === 0) continue;
      const err = await addRoomCharge({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        category: itemSection,
        lines: sectionLines.map(({ name, qty, price }) => ({ name, qty, price, kind: itemSection })),
      });
      if (err) {
        setBusy(false);
        setError(err);
        return;
      }
    }

    if (payNow) {
      const err = await recordExtraPayment({
        bookingId: selectedGuest.bookingId,
        roomLabel: selectedGuest.room,
        guest: selectedGuest.guest,
        amount: total,
        method,
      });
      if (err) {
        setBusy(false);
        setError(`The sale was added to the folio, but payment was not recorded: ${err}`);
        onChanged?.();
        return;
      }
    }

    setInvoiceDoc({
      invoice: selectedGuest.invoice,
      title: 'Reception Sale',
      category: 'sale',
      client: selectedGuest.guest,
      room: selectedGuest.room,
      issuedAt,
      items: invoiceItems,
      total,
      method: payNow ? method : 'Room folio',
      status: payNow ? 'Paid' : 'Charged to room',
    });
    setBusy(false);
    reset(`K${total.toLocaleString()} ${payNow ? 'paid' : 'charged'} · ${selectedGuest.room}`);
  };

  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="flex flex-col gap-4 rounded-2xl border border-sand-line bg-sand-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ochre-ink">{title}</p>
              <h2 className="mt-1 font-display text-2xl font-bold">Walk-in & Room Sales</h2>
            </div>
            <button
              type="button"
              onClick={loadTestPrices}
              disabled={seeding}
              className="min-h-9 rounded-lg bg-bark-soft px-3 text-xs font-semibold text-bark disabled:opacity-50"
            >
              {seeding ? 'Loading…' : 'Load Zambia samples'}
            </button>
          </div>
          <p className="rounded-xl bg-ochre-chip px-3 py-2 text-xs text-ochre-ink">
            Zambia-inspired sample menu: soft drinks, water, Maheu, Munkoyo, local beers, and liquor. Prices are dummy Kwacha figures; existing menu prices are not overwritten.
          </p>

          {sections.length > 1 && (
            <div className="flex w-fit rounded-xl bg-bark-soft p-0.5">
              {sections.map((itemSection) => (
              <button
                key={itemSection}
                type="button"
                onClick={() => setSection(itemSection)}
                className={`min-h-9 rounded-lg px-4 text-sm font-semibold ${
                  section === itemSection ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted'
                }`}
              >
                {itemSection === 'bar' ? 'Beverages' : 'Restaurant'}
              </button>
              ))}
            </div>
          )}

          <div className="grid max-h-[440px] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
            {loading ? (
              <p className="col-span-full py-8 text-center text-sm text-bark-muted">Loading menu…</p>
            ) : activeItems.length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-sand-line px-4 py-8 text-center">
                <p className="text-sm font-semibold">No active {section} items</p>
                <p className="mt-1 text-xs text-bark-muted">Use “Load Zambia samples” or ask Bar & Restaurant to add menu items.</p>
              </div>
            ) : (
              activeItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addItem(item)}
                  className="flex min-h-[76px] items-center justify-between gap-3 rounded-xl border border-sand-line bg-sand px-3 py-3 text-left hover:border-ochre hover:bg-ochre-chip"
                >
                  <span className="font-semibold">{item.name}</span>
                  <span className="shrink-0 rounded-lg bg-bark-deep px-2.5 py-1.5 text-sm font-bold text-sand-card">
                    K{item.price.toLocaleString()} +
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-2xl border border-sand-line bg-sand-card p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bark-muted">Current order</p>
            <h3 className="mt-1 font-display text-xl font-bold">
              {lines.length} item{lines.length === 1 ? '' : 's'}
            </h3>
          </div>
          {lines.length === 0 ? (
            <p className="rounded-xl bg-bark-soft px-3 py-6 text-center text-sm text-bark-muted">
              Tap a menu item to add it to the sale.
            </p>
          ) : (
            <div className="flex max-h-64 flex-col divide-y divide-sand-line overflow-y-auto rounded-xl border border-sand-line">
              {lines.map((line) => (
                <div key={line.id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{line.name}</span>
                    <span className="text-xs text-bark-muted">{line.section === 'bar' ? 'Bar' : 'Restaurant'} · K{line.price.toLocaleString()} each</span>
                  </span>
                  <button type="button" onClick={() => changeQty(line.id, -1)} className="h-8 w-8 rounded-lg bg-bark-soft font-bold text-bark">−</button>
                  <span className="w-6 text-center font-semibold">{line.qty}</span>
                  <button type="button" onClick={() => changeQty(line.id, 1)} className="h-8 w-8 rounded-lg bg-bark-soft font-bold text-bark">+</button>
                  <span className="w-20 text-right font-semibold">K{(line.qty * line.price).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-sand-line pt-3">
            <span className="font-semibold text-bark-muted">Total</span>
            <span className="font-display text-2xl font-bold">K{total.toLocaleString()}</span>
          </div>

          <div className="flex w-fit rounded-xl bg-bark-soft p-0.5">
            {(['walk-in', 'in-house'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => { setClientType(type); setError(null); }}
                className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold ${
                  clientType === type ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted'
                }`}
              >
                {type === 'walk-in' ? 'Walk-in' : 'In-house guest'}
              </button>
            ))}
          </div>

          {clientType === 'walk-in' && showCustomerName ? (
            <input
              className={FIELD}
              placeholder="Customer name (optional)"
              value={clientName}
              onChange={(event) => setClientName(event.target.value)}
            />
          ) : (
            <select className={FIELD} value={guestKey} onChange={(event) => setGuestKey(event.target.value)}>
              <option value="">Choose an in-house guest</option>
              {inHouse.map((guest) => (
                <option key={`${guest.bookingId}:${guest.roomId}`} value={`${guest.bookingId}:${guest.roomId}`}>
                  {guest.room} · {guest.guest}{guest.balance > 0 ? ` · owes K${guest.balance.toLocaleString()}` : ''}
                </option>
              ))}
            </select>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
            Payment method
            <select className={FIELD} value={method} onChange={(event) => setMethod(event.target.value)}>
              {METHODS.map((paymentMethod) => <option key={paymentMethod}>{paymentMethod}</option>)}
            </select>
          </label>

          {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}
          {saved && <p className="rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">{saved}</p>}

          {clientType === 'walk-in' ? (
            <button
              type="button"
              onClick={settleWalkIn}
              disabled={busy || lines.length === 0}
              className="min-h-12 rounded-xl bg-ochre px-4 text-sm font-bold text-sand-card hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? 'Recording…' : `Record & pay · K${total.toLocaleString()}`}
            </button>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => settleInHouse(false)}
                disabled={busy || lines.length === 0 || !selectedGuest}
                className="min-h-12 flex-1 rounded-xl bg-bark-deep px-3 text-sm font-bold text-sand-card disabled:opacity-50"
              >
                Charge to room
              </button>
              <button
                type="button"
                onClick={() => settleInHouse(true)}
                disabled={busy || lines.length === 0 || !selectedGuest}
                className="min-h-12 flex-1 rounded-xl bg-ochre px-3 text-sm font-bold text-sand-card disabled:opacity-50"
              >
                Paid now · K{total.toLocaleString()}
              </button>
            </div>
          )}
        </section>
      </div>
      {invoiceDoc && <ServiceInvoiceModal invoice={invoiceDoc} onClose={() => setInvoiceDoc(null)} />}
    </>
  );
}

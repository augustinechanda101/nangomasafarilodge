import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createRestaurantFoodOrder, fetchMenuItems,
} from '../lib/data';
import type { InHouseGuest, MenuItem, ServiceInvoice } from '../lib/staffTypes';
import { useProfile } from '../lib/auth';
import ServiceInvoiceModal from './ServiceInvoiceModal';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';
const METHODS = ['Cash', 'Mobile money', 'Bank transfer'];

interface Props {
  inHouse: InHouseGuest[];
  onChanged?: () => void;
}

interface OrderLine {
  item: MenuItem;
  qty: number;
}

export default function RestaurantOrderPanel({ inHouse, onChanged }: Props) {
  const profile = useProfile();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [clientType, setClientType] = useState<'walk-in' | 'in-house'>('walk-in');
  const [guestKey, setGuestKey] = useState('');
  const [method, setMethod] = useState(METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<ServiceInvoice | null>(null);

  const load = useCallback(() => {
    fetchMenuItems()
      .then(setMenu)
      .catch((reason) => setError(reason.message ?? 'Could not load the restaurant menu'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const foodMenu = useMemo(
    () => menu.filter((item) => item.active && item.section === 'restaurant'),
    [menu],
  );
  const filteredFoodMenu = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? foodMenu.filter((item) => item.name.toLowerCase().includes(query)) : foodMenu;
  }, [foodMenu, search]);
  const total = lines.reduce((sum, line) => sum + line.qty * line.item.price, 0);
  const guest = inHouse.find((item) => `${item.bookingId}:${item.roomId}` === guestKey);

  const addItem = (item: MenuItem) =>
    setLines((current) => {
      const found = current.find((line) => line.item.id === item.id);
      return found
        ? current.map((line) => line.item.id === item.id ? { ...line, qty: line.qty + 1 } : line)
        : [...current, { item, qty: 1 }];
    });

  const changeQty = (itemId: number, change: number) =>
    setLines((current) => current
      .map((line) => line.item.id === itemId ? { ...line, qty: line.qty + change } : line)
      .filter((line) => line.qty > 0));

  const placeOrder = async () => {
    if (!lines.length) {
      setError('Add food items to the order first');
      return;
    }
    if (clientType === 'in-house' && !guest) {
      setError('Choose the in-house room for this order');
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    const issuedAt = new Date().toISOString();
    const result = await createRestaurantFoodOrder({
      items: lines.map(({ item, qty }) => ({ id: item.id, qty })),
      method,
      bookingId: clientType === 'in-house' ? guest?.bookingId : undefined,
    });
    setBusy(false);
    if ('error' in result) {
      setError(result.error);
      return;
    }

    setSaved(`${result.orderNumber} · PENDING · taken by ${profile?.name || 'staff'}`);
    setInvoice({
      invoice: result.invoice,
      title: `Food order ${result.orderNumber}`,
      category: 'restaurant',
      client: guest?.guest ?? 'Walk-in',
      room: guest?.room,
      issuedAt,
      items: result.items.map(({ name, qty, price }) => ({ name, qty, price })),
      total: result.amount,
      method: guest ? 'Room folio' : method,
      status: guest ? 'Charged to room' : 'Paid',
    });
    setLines([]);
    onChanged?.();
  };

  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="flex flex-col gap-4 rounded-2xl border border-sand-line bg-sand-card p-4">
          <header>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ochre-ink">Kitchen ticket</p>
            <h2 className="mt-1 font-display text-2xl font-bold">New food order</h2>
            <p className="mt-1 text-sm text-bark-muted">
              Place the order to create a pending ticket. The staff member taking it is recorded automatically.
            </p>
          </header>

          <div className="flex min-h-11 items-center gap-2 rounded-xl border border-bark-field bg-sand-card px-3 focus-within:outline focus-within:outline-2 focus-within:outline-ochre">
            <svg aria-hidden="true" className="shrink-0 text-bark-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <input
              aria-label="Search food menu"
              className="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-bark outline-none placeholder:text-bark-muted"
              placeholder="Search food…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-bark-muted hover:bg-bark-soft hover:text-bark"
              >
                Clear
              </button>
            )}
          </div>

          <div className="grid max-h-[60vh] grid-cols-1 gap-2 overflow-y-auto overscroll-contain scroll-smooth sm:max-h-[460px] sm:grid-cols-2">
            {loading ? (
              <p className="col-span-full py-8 text-center text-sm text-bark-muted">Loading food menu…</p>
            ) : foodMenu.length === 0 ? (
              <p className="col-span-full rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">
                No active food items. Add them under Menu & prices.
              </p>
            ) : filteredFoodMenu.length === 0 ? (
              <p className="col-span-full rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">
                No food items match “{search}”.
              </p>
            ) : (
              filteredFoodMenu.map((item) => (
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
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bark-muted">Order summary</p>
            <h3 className="mt-1 font-display text-xl font-bold">{lines.length} food item{lines.length === 1 ? '' : 's'}</h3>
          </div>

          {lines.length === 0 ? (
            <p className="rounded-xl bg-bark-soft px-3 py-7 text-center text-sm text-bark-muted">Tap food items to build the order.</p>
          ) : (
            <div className="flex max-h-64 flex-col divide-y divide-sand-line overflow-y-auto overscroll-contain scroll-smooth rounded-xl border border-sand-line">
              {lines.map(({ item, qty }) => (
                <div key={item.id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>
                  <button type="button" onClick={() => changeQty(item.id, -1)} className="h-8 w-8 rounded-lg bg-bark-soft font-bold text-bark">−</button>
                  <span className="w-6 text-center font-semibold">{qty}</span>
                  <button type="button" onClick={() => changeQty(item.id, 1)} className="h-8 w-8 rounded-lg bg-bark-soft font-bold text-bark">+</button>
                  <span className="w-20 text-right font-semibold">K{(qty * item.price).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-sand-line pt-3">
            <span className="font-semibold text-bark-muted">Order total</span>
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
                {type === 'walk-in' ? 'Walk-in order' : 'In-house guest'}
              </button>
            ))}
          </div>

          {clientType === 'in-house' ? (
            <select className={FIELD} value={guestKey} onChange={(event) => setGuestKey(event.target.value)}>
              <option value="">Choose an in-house guest</option>
              {inHouse.map((item) => (
                <option key={`${item.bookingId}:${item.roomId}`} value={`${item.bookingId}:${item.roomId}`}>
                  {item.room} · {item.guest}
                </option>
              ))}
            </select>
          ) : (
            <label className="flex flex-col gap-1 text-xs font-semibold text-bark-muted">
              Payment method
              <select className={FIELD} value={method} onChange={(event) => setMethod(event.target.value)}>
                {METHODS.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
          )}

          {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}
          {saved && (
            <p className="rounded-xl bg-ochre-chip px-3 py-2 text-sm font-semibold text-ochre-ink">
              Ticket created: {saved}. Go to Kitchen queue and mark it served when delivered.
            </p>
          )}

          <button
            type="button"
            onClick={placeOrder}
            disabled={busy || lines.length === 0 || (clientType === 'in-house' && !guest)}
            className="min-h-12 rounded-xl bg-ochre px-4 text-sm font-bold text-sand-card hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? 'Creating ticket…' : `Place food order · K${total.toLocaleString()}`}
          </button>
        </section>
      </div>
      {invoice && <ServiceInvoiceModal invoice={invoice} onClose={() => setInvoice(null)} />}
    </>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchRestaurantOrders, markRestaurantOrderServed, type RestaurantOrder } from '../lib/data';
import { supabase } from '../lib/supabase';

function timeLabel(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function elapsedClock(startedAt: string, stoppedAt: string | undefined, now: number): string {
  const start = new Date(startedAt).getTime();
  const end = stoppedAt ? new Date(stoppedAt).getTime() : now;
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}

function lusakaDate(value: string | Date): string {
  return new Date(value).toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

function nextDate(date: string): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function untilNextLusakaDay(): number {
  const today = lusakaDate(new Date());
  const nextMidnight = new Date(`${nextDate(today)}T00:00:00+02:00`).getTime();
  return Math.max(1000, nextMidnight - Date.now() + 1000);
}

export default function RestaurantOrderQueue() {
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [filter, setFilter] = useState<'pending' | 'served'>('pending');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const load = useCallback(() => {
    fetchRestaurantOrders()
      .then(setOrders)
      .catch((reason) => setError(reason.message ?? 'Could not load the kitchen queue'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refreshAtMidnight = () => {
      load();
      timer = setTimeout(refreshAtMidnight, untilNextLusakaDay());
    };
    timer = setTimeout(refreshAtMidnight, untilNextLusakaDay());
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const onActivity = () => load();
    window.addEventListener('nangoma-activity-changed', onActivity);
    const channel = supabase
      .channel('restaurant-order-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_orders' }, load)
      .subscribe();
    return () => {
      window.removeEventListener('nangoma-activity-changed', onActivity);
      supabase.removeChannel(channel);
    };
  }, [load]);

  const today = lusakaDate(new Date());
  const todayPending = orders.filter((order) => order.status === 'pending' && lusakaDate(order.createdAt) === today);
  const overduePending = orders.filter((order) => order.status === 'pending' && lusakaDate(order.createdAt) < today);
  const todayServed = orders.filter((order) => order.status === 'served' && order.servedAt && lusakaDate(order.servedAt) === today);
  const visibleOrders = useMemo(
    () => filter === 'pending'
      ? [...todayPending, ...overduePending].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      : [...todayServed].sort((a, b) => (b.servedAt ?? '').localeCompare(a.servedAt ?? '')),
    [filter, todayPending, overduePending, todayServed],
  );

  const markServed = async (order: RestaurantOrder) => {
    setBusyId(order.id);
    setError(null);
    setSaved(null);
    const err = await markRestaurantOrderServed(order.id);
    setBusyId(null);
    if (err) {
      setError(err);
      return;
    }
    setSaved(`${order.orderNumber} marked as served.`);
    load();
  };

  const pendingCount = todayPending.length;
  const servedCount = todayServed.length;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl bg-bark-deep p-5 text-sand-card sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ochre">Kitchen pass</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Food order queue</h2>
          </div>
          <button
            type="button"
            onClick={load}
            className="min-h-10 rounded-xl bg-sand-card/10 px-4 text-sm font-semibold text-sand-card hover:bg-sand-card/20"
          >
            Refresh
          </button>
        </div>
      </section>

      <div className="flex w-fit rounded-xl bg-bark-soft p-1">
        {([
          ['pending', `Pending today · ${pendingCount}`],
          ['served', `Served today · ${servedCount}`],
        ] as const).map(([status, label]) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${
              filter === status ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted'
            }`}
          >
            {label}
          </button>
        ))}
        {overduePending.length > 0 && (
          <span className="self-center rounded-full bg-brick-chip px-3 py-1.5 text-xs font-semibold text-brick-ink">
            Overdue · {overduePending.length}
          </span>
        )}
      </div>

      {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}
      {saved && <p className="rounded-xl bg-savanna-chip px-3 py-2 text-sm font-semibold text-savanna-ink">{saved}</p>}

      {loading ? (
        <p className="rounded-xl bg-sand-card px-3 py-8 text-center text-sm text-bark-muted">Loading orders…</p>
      ) : visibleOrders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-sand-line bg-sand-card px-3 py-10 text-center text-sm text-bark-muted">
          {filter === 'pending' ? 'No food orders waiting to be served.' : 'No orders served today.'}
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleOrders.map((order) => (
            <article key={order.id} className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
              <header className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-xl font-bold">{order.orderNumber}</p>
                  <p className="text-xs text-bark-muted">Ordered {timeLabel(order.createdAt)}</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-ochre-ink">
                    {order.status === 'pending' ? 'Waiting' : 'Time to serve'}{' '}
                    {elapsedClock(order.createdAt, order.servedAt, clockNow)}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
                  order.status === 'pending' ? 'bg-gray-600' : 'bg-gray-500'
                }`}>
                  {order.status}
                </span>
                {order.status === 'pending' && lusakaDate(order.createdAt) < today && (
                  <span className="rounded-full bg-brick-chip px-3 py-1 text-xs font-bold uppercase tracking-wide text-brick-ink">
                    overdue
                  </span>
                )}
              </header>

              <div className="rounded-xl bg-sand px-3 py-2">
                {order.items.map((item, index) => (
                  <div key={`${order.id}-${index}`} className="flex justify-between gap-3 py-1 text-sm">
                    <span className="min-w-0 flex-1">{item.qty} × {item.name}</span>
                    <span className="shrink-0 font-medium">K{(item.qty * item.price).toLocaleString()}</span>
                  </div>
                ))}
                <div className="mt-1 flex justify-between border-t border-sand-line pt-2 text-sm font-bold">
                  <span>Total</span>
                  <span>K{order.amount.toLocaleString()}</span>
                </div>
              </div>

              <div className="text-xs leading-5 text-bark-muted">
                <p><span className="font-semibold text-bark">Taken by:</span> {order.createdBy}</p>
                <p>
                  <span className="font-semibold text-bark">For:</span>{' '}
                  {order.room ? `${order.guest} · Room ${order.room}` : 'Walk-in'}
                </p>
                <p><span className="font-semibold text-bark">Bill:</span> {order.paymentMethod} · {order.invoice}</p>
                {order.servedAt && (
                  <p>
                    <span className="font-semibold text-bark">Served by:</span> {order.servedBy ?? 'Staff'}
                    {' · '}{timeLabel(order.servedAt)}
                  </p>
                )}
              </div>

              {order.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => markServed(order)}
                  disabled={busyId === order.id}
                  className="min-h-11 rounded-xl bg-savanna-ink px-4 text-sm font-bold text-sand-card hover:brightness-110 disabled:opacity-60"
                >
                  {busyId === order.id ? 'Updating…' : 'Mark served'}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

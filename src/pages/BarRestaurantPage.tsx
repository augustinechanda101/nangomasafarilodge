import { useCallback, useEffect, useState } from 'react';
import {
  fetchInHouseGuests, fetchRecentCharges, type RecentCharge,
} from '../lib/data';
import { supabase } from '../lib/supabase';
import type { InHouseGuest } from '../lib/staffTypes';
import BillBuilder from '../components/BillBuilder';
import BarRestaurantFinancePanel from '../components/BarRestaurantFinancePanel';
import MenuManager from '../components/MenuManager';
import RestaurantOrderPanel from '../components/RestaurantOrderPanel';
import RestaurantOrderQueue from '../components/RestaurantOrderQueue';
import ReceptionSalesPanel from '../components/ReceptionSalesPanel';
import StaffHeader from '../components/StaffHeader';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

const CATEGORY_LABEL: Record<string, string> = {
  restaurant: 'Restaurant',
  bar: 'Bar',
  activity: 'Activity',
  event: 'Event',
};

type DeskView = 'new-order' | 'queue' | 'beverages' | 'rooms' | 'finance' | 'menu';

function lusakaToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' });
}

// Bar & Restaurant portal: see who's in-house, attach bills to rooms,
// and maintain the menu.
export default function BarRestaurantPage() {
  const [guests, setGuests] = useState<InHouseGuest[]>([]);
  const [recent, setRecent] = useState<RecentCharge[]>([]);
  const [q, setQ] = useState('');
  const [billFor, setBillFor] = useState<InHouseGuest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<DeskView>('new-order');

  const load = useCallback(() => {
    fetchInHouseGuests().then(setGuests).catch((e) => setError(e.message ?? 'Failed to load guests'));
    fetchRecentCharges(lusakaToday()).then(setRecent).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);

  // Refresh live when a charge lands (this tab or another device)
  useEffect(() => {
    const onPing = () => load();
    window.addEventListener('nangoma-activity-changed', onPing);
    const channel = supabase
      .channel('bar-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'charges' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, load)
      .subscribe();
    return () => {
      window.removeEventListener('nangoma-activity-changed', onPing);
      supabase.removeChannel(channel);
    };
  }, [load]);

  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? guests.filter((g) => [g.guest, g.room].some((v) => v.toLowerCase().includes(needle)))
    : guests;
  const outstandingTotal = guests.reduce((sum, guest) => sum + Math.max(0, guest.balance), 0);
  const activeRoomBills = recent.filter((charge) => !charge.voided);

  return (
    <div className="min-h-screen bg-sand font-sans text-bark">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-6 lg:px-8">
        <StaffHeader role="Bar & Restaurant" />

        {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

        <section className="relative isolate overflow-hidden rounded-[28px] bg-bark-deep px-5 py-6 text-sand-card shadow-lg sm:px-8 sm:py-8">
          <div className="pointer-events-none absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-ochre/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 left-1/3 -z-10 h-64 w-64 rounded-full bg-savanna/20 blur-3xl" />
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ochre">Service floor · Nangoma Lodge</p>
              <h1 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl">
                Pour, serve, and settle.
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-sand-card/75">
                Room folios, walk-in sales, and the shared food and beverages menu — all in one service desk.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:min-w-[420px]">
              <div className="rounded-2xl border border-sand-card/10 bg-sand-card/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-sand-card/60">In-house</p>
                <p className="mt-1 font-display text-2xl font-bold">{guests.length}</p>
                <p className="text-[10px] text-sand-card/60">rooms</p>
              </div>
              <div className="rounded-2xl border border-sand-card/10 bg-sand-card/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-sand-card/60">Extras owing</p>
                <p className="mt-1 truncate font-display text-xl font-bold">K{outstandingTotal.toLocaleString()}</p>
                <p className="text-[10px] text-sand-card/60">room folios</p>
              </div>
              <div className="rounded-2xl border border-sand-card/10 bg-sand-card/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-sand-card/60">Room bills</p>
                <p className="mt-1 font-display text-2xl font-bold">{activeRoomBills.length}</p>
                <p className="text-[10px] text-sand-card/60">today</p>
              </div>
            </div>
          </div>
        </section>

        <nav className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-bark-soft p-1" aria-label="Bar and restaurant sections">
          {([
            ['new-order', 'New order'],
            ['queue', 'Kitchen queue'],
            ['beverages', 'Beverages'],
            ['rooms', 'In-house folios'],
            ['finance', 'Finance'],
            ['menu', 'Menu & prices'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${
                view === id ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {view === 'new-order' && (
          <RestaurantOrderPanel
            inHouse={guests}
            onChanged={load}
          />
        )}

        {view === 'queue' && <RestaurantOrderQueue />}

        {view === 'beverages' && (
          <ReceptionSalesPanel
            title="Beverages counter sale"
            sections={['bar']}
            showCustomerName={false}
            inHouse={guests}
            onChanged={load}
          />
        )}

        {view === 'finance' && <BarRestaurantFinancePanel />}

        {view === 'menu' && (
          <div className="grid gap-4 lg:grid-cols-[0.7fr_1.3fr]">
            <section className="rounded-2xl bg-bark-deep p-5 text-sand-card">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ochre">The shared menu</p>
              <h2 className="mt-2 font-display text-2xl font-bold">One list. Every till.</h2>
              <p className="mt-2 text-sm leading-6 text-sand-card/70">
                Update food and beverage prices here. Changes appear in the Beverages point of sale and conference catering.
              </p>
            </section>
            <MenuManager />
          </div>
        )}

        {view === 'rooms' && (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ochre-ink">Room service</p>
                  <h2 className="font-display text-2xl font-bold">In-house folios</h2>
                </div>
                <span className="text-sm text-bark-muted">{guests.length} checked in</span>
              </div>
              <input
                className={FIELD}
                placeholder="Search guest or room…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <div className="flex max-h-[520px] flex-col divide-y divide-sand-line overflow-y-auto rounded-xl border border-sand-line">
                {filtered.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-bark-muted">
                    {guests.length === 0 ? 'No guests checked in right now' : `No match for “${q}”`}
                  </p>
                ) : (
                  filtered.map((g) => (
                    <div key={`${g.bookingId}-${g.roomId}`} className="flex flex-wrap items-center gap-3 px-3 py-3">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{g.guest}</span>
                        <span className="text-xs text-bark-muted">{g.room}{g.location ? ` · ${g.location}` : ''}</span>
                      {g.lastSettlementAt && (
                        <span className="mt-1 block text-[11px] text-bark-muted">
                          {g.balance > 0 ? 'Last extras payment' : 'Last settled'}
                          {g.lastSettledBy ? ` by ${g.lastSettledBy}` : ''}
                          {' · '}
                          {new Date(g.lastSettlementAt).toLocaleString('en-GB', {
                            timeZone: 'Africa/Lusaka',
                            day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                      {g.balance > 0 ? (
                        <span className="rounded-full bg-brick-chip px-2.5 py-1 text-xs font-semibold text-brick-ink">
                          owes K{g.balance.toLocaleString()}
                        </span>
                      ) : (g.extrasTotal ?? 0) > 0 ? (
                        <span className="rounded-full bg-gray-600 px-2.5 py-1 text-xs font-semibold">
                          settled
                        </span>
                      ) : (
                        <span className="rounded-full bg-bark-soft px-2.5 py-1 text-xs font-semibold text-bark-muted">
                          no extras
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setBillFor(g)}
                        className="min-h-10 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90"
                      >
                        Add to room
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ochre-ink">Live ledger</p>
                  <h2 className="font-display text-2xl font-bold">Today’s room bills</h2>
                </div>
                <span className="text-sm font-semibold">K{activeRoomBills.reduce((sum, item) => sum + item.amount, 0).toLocaleString()}</span>
              </div>
              <div className="flex max-h-[580px] flex-col gap-2 overflow-y-auto">
                {recent.length === 0 ? (
                  <p className="rounded-xl bg-bark-soft px-3 py-8 text-center text-sm text-bark-muted">No room bills yet today.</p>
                ) : (
                  recent.map((charge) => (
                    <article
                      key={charge.id}
                      className={`rounded-xl border border-sand-line px-3 py-3 ${charge.voided ? 'opacity-50 line-through' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{charge.description}</p>
                          <p className="mt-1 text-xs text-bark-muted">
                            {new Date(charge.createdAt).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lusaka', hour: '2-digit', minute: '2-digit' })}
                            {' · '}{charge.roomLabel}{' · '}{CATEGORY_LABEL[charge.category] ?? charge.category}
                            {charge.addedBy ? ` · by ${charge.addedBy}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold">K{charge.amount.toLocaleString()}</span>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {billFor && (
        <BillBuilder
          bookingId={billFor.bookingId}
          roomLabel={billFor.room}
          guest={billFor.guest}
          onDone={load}
          onClose={() => setBillFor(null)}
        />
      )}
    </div>
  );
}

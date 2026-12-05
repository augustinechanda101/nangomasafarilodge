import { useEffect, useMemo, useState } from 'react';
import { addRoomCharge, fetchMenuItems, fetchServices } from '../lib/data';
import type { BillLine, ChargeCategory, MenuItem, Service } from '../lib/staffTypes';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';
const SPINNER = <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />;

type CatalogEntry = { name: string; price: number; kind: ChargeCategory };
const SECTIONS: { kind: ChargeCategory; label: string }[] = [
  { kind: 'restaurant', label: 'Restaurant' },
  { kind: 'bar', label: 'Bar' },
  { kind: 'activity', label: 'Activities' },
  { kind: 'event', label: 'Events & Conference' },
];

interface Props {
  bookingId: number;
  roomLabel: string; // e.g. "Room 3"
  guest: string;
  onDone: () => void; // after a bill is attached (parent reloads)
  onClose: () => void;
}

// Menu-based bill builder — search the real menu, add quantities, attach to a room.
export default function BillBuilder({ bookingId, roomLabel, guest, onDone, onClose }: Props) {
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [lines, setLines] = useState<BillLine[]>([]);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchMenuItems(), fetchServices()])
      .then(([menu, services]) => {
        const entries: CatalogEntry[] = [
          ...menu.filter((m: MenuItem) => m.active).map((m) => ({ name: m.name, price: m.price, kind: m.section as ChargeCategory })),
          ...services.filter((s: Service) => s.active).map((s) => ({ name: s.name, price: s.price, kind: s.category as ChargeCategory })),
        ];
        setCatalog(entries);
      })
      .catch((e) => setError(e.message ?? 'Failed to load menu'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? catalog.filter((c) => c.name.toLowerCase().includes(needle)) : catalog;
  }, [catalog, q]);

  const add = (entry: CatalogEntry | (Omit<BillLine, 'qty'>)) => {
    setLines((prev) => {
      const i = prev.findIndex((l) => l.name === entry.name && l.price === entry.price);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], qty: next[i].qty + 1 };
        return next;
      }
      return [...prev, { name: entry.name, price: entry.price, qty: 1, kind: entry.kind }];
    });
  };

  const bump = (i: number, delta: number) =>
    setLines((prev) =>
      prev
        .map((l, j) => (j === i ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    );

  const addCustom = () => {
    const price = Number(customPrice);
    if (!customName.trim() || !price || price <= 0) return;
    add({ name: customName.trim(), price, kind: 'custom' });
    setCustomName('');
    setCustomPrice('');
  };

  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);

  const attach = async () => {
    setBusy(true);
    setError(null);
    // Bill category = the dominant section (custom lines count as restaurant)
    const counts = new Map<ChargeCategory, number>();
    for (const l of lines) {
      const k: ChargeCategory = l.kind === 'custom' ? 'restaurant' : l.kind;
      counts.set(k, (counts.get(k) ?? 0) + l.qty);
    }
    const category = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'restaurant';
    const err = await addRoomCharge({ bookingId, roomLabel, guest, category, lines });
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-bark/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 overflow-auto rounded-2xl border border-sand-line bg-sand-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-sans text-xl font-semibold">New bill — {roomLabel}</h3>
            <p className="text-sm text-bark-muted">{guest}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 w-10 rounded-xl bg-bark-soft text-bark hover:bg-bark-off"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <input
          className={FIELD}
          placeholder="Search menu…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />

        {/* Catalog — the real menu, grouped by section */}
        <div className="max-h-56 overflow-y-auto rounded-xl border border-sand-line">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <span className="inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
            </div>
          ) : (
            SECTIONS.map((sec) => {
              const items = filtered.filter((c) => c.kind === sec.kind);
              if (items.length === 0) return null;
              return (
                <div key={sec.kind}>
                  <div className="sticky top-0 bg-bark-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-bark">
                    {sec.label}
                  </div>
                  {items.map((c) => (
                    <button
                      key={`${sec.kind}-${c.name}`}
                      type="button"
                      onClick={() => add(c)}
                      className="flex w-full items-center justify-between gap-3 border-t border-sand-line px-3 py-2 text-left text-sm hover:bg-sand"
                    >
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="text-bark-muted">K{c.price.toLocaleString()}</span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ochre text-sm font-bold text-sand-card">+</span>
                    </button>
                  ))}
                </div>
              );
            })
          )}
          {!loading && filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-bark-muted">Nothing matches “{q}”</p>
          )}
        </div>

        {/* Custom line — off-menu items */}
        <div className="flex items-center gap-2">
          <input
            className={`${FIELD} flex-1`}
            placeholder="Custom item…"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
          />
          <input
            className={`${FIELD} w-24`}
            placeholder="K"
            inputMode="numeric"
            value={customPrice}
            onChange={(e) => setCustomPrice(e.target.value)}
          />
          <button
            type="button"
            onClick={addCustom}
            className="min-h-10 rounded-xl bg-bark-soft px-3 text-sm font-semibold text-bark hover:bg-bark-off"
          >
            Add
          </button>
        </div>

        {/* Bill lines */}
        <div className="flex flex-col gap-1 rounded-xl border border-sand-line p-3">
          {lines.length === 0 ? (
            <p className="py-2 text-center text-sm text-bark-muted">No items yet — tap menu items above</p>
          ) : (
            lines.map((l, i) => (
              <div key={`${l.name}-${l.price}`} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <button
                  type="button"
                  onClick={() => bump(i, -1)}
                  className="h-7 w-7 rounded-lg bg-bark-soft text-sm font-bold text-bark"
                >
                  −
                </button>
                <span className="w-6 text-center font-semibold">{l.qty}</span>
                <button
                  type="button"
                  onClick={() => bump(i, 1)}
                  className="h-7 w-7 rounded-lg bg-bark-soft text-sm font-bold text-bark"
                >
                  +
                </button>
                <span className="w-16 text-right font-semibold">K{(l.qty * l.price).toLocaleString()}</span>
              </div>
            ))
          )}
          <div className="mt-1 flex items-center justify-between border-t border-sand-line pt-2 text-sm">
            <span className="font-semibold text-bark-muted">Total</span>
            <span className="font-display text-lg font-bold">K{total.toLocaleString()}</span>
          </div>
        </div>

        {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

        <button
          type="button"
          onClick={attach}
          disabled={busy || lines.length === 0}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ochre px-3.5 text-sm font-semibold text-sand-card hover:bg-primary/90 disabled:opacity-50"
        >
          {busy ? SPINNER : null}
          Attach K{total.toLocaleString()} to {roomLabel}
        </button>
      </div>
    </div>
  );
}

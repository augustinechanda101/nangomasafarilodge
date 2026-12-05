import { useCallback, useEffect, useState } from 'react';
import { fetchServices, saveService } from '../lib/data';
import type { Service } from '../lib/staffTypes';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

interface Props {
  category: 'activity' | 'event';
  // Management edits prices; everyone else gets a read-only reference list
  canManage?: boolean;
}

// Shared price-list panel. The Manage toggle (add / edit / hide items) only
// renders for management — reception sees the plain list.
export default function PriceListManager({ category, canManage = false }: Props) {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');

  const load = useCallback(() => {
    fetchServices(category)
      .then(setServices)
      .catch((e) => setError(e.message ?? 'Failed to load services'))
      .finally(() => setLoading(false));
  }, [category]);

  useEffect(() => { load(); }, [load]);

  const saveNew = async () => {
    const price = Number(newPrice);
    if (!newName.trim() || !price || price <= 0) return;
    const err = await saveService({ name: newName, category, price });
    if (err) {
      setError(err);
      return;
    }
    setNewName('');
    setNewPrice('');
    load();
  };

  const saveEdit = async (s: Service) => {
    const price = Number(editPrice);
    if (!editName.trim() || !price || price <= 0) return;
    const err = await saveService({ id: s.id, name: editName, category, price, active: s.active });
    setEditId(null);
    if (err) {
      setError(err);
      return;
    }
    load();
  };

  const toggleActive = async (s: Service) => {
    const err = await saveService({ id: s.id, name: s.name, category, price: s.price, active: !s.active });
    if (err) setError(err);
    else load();
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xl font-medium uppercase tracking-wide text-gray-900">Price list</h3>
        {canManage && (
          <button
            type="button"
            onClick={() => setManage(!manage)}
            className="min-h-10 rounded-xl bg-bark-soft px-3.5 text-sm font-semibold text-bark hover:bg-bark-off"
          >
            {manage ? 'Done' : 'Manage'}
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {canManage && manage && (
        <div className="flex items-center gap-2">
          <input
            className={`${FIELD} flex-1`}
            placeholder={category === 'activity' ? 'New activity…' : 'New service…'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <input
            className={`${FIELD} w-24`}
            placeholder="K"
            inputMode="numeric"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
          />
          <button
            type="button"
            onClick={saveNew}
            className="min-h-10 rounded-xl bg-ochre px-3 text-sm font-semibold text-sand-card hover:bg-primary/90"
          >
            Add
          </button>
        </div>
      )}

      <div className="flex flex-col divide-y divide-sand-line rounded-xl border border-sand-line">
        {services.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-bark-muted">
            {loading ? 'Loading…' : 'No items yet'}
          </p>
        ) : (
          services.map((s) =>
            canManage && manage && editId === s.id ? (
              <div key={s.id} className="flex items-center gap-2 px-3 py-2">
                <input className={`${FIELD} flex-1`} value={editName} onChange={(e) => setEditName(e.target.value)} />
                <input className={`${FIELD} w-20`} inputMode="numeric" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
                <button type="button" onClick={() => saveEdit(s)} className="min-h-9 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card">Save</button>
                <button type="button" onClick={() => setEditId(null)} className="min-h-9 rounded-lg bg-bark-soft px-3 text-xs font-semibold text-bark">✕</button>
              </div>
            ) : (
              <div key={s.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${s.active ? '' : 'opacity-50'}`}>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="font-semibold">K{s.price.toLocaleString()}</span>
                {canManage && manage && (
                  <>
                    <button
                      type="button"
                      onClick={() => { setEditId(s.id); setEditName(s.name); setEditPrice(String(s.price)); }}
                      className="min-h-8 rounded-lg bg-bark-soft px-2.5 text-xs font-semibold text-bark"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(s)}
                      className="min-h-8 rounded-lg bg-bark-soft px-2.5 text-xs font-semibold text-bark"
                    >
                      {s.active ? 'Hide' : 'Show'}
                    </button>
                  </>
                )}
              </div>
            ),
          )
        )}
      </div>
    </section>
  );
}

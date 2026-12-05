import { useCallback, useEffect, useState } from 'react';
import { fetchMenuItems, saveMenuItem } from '../lib/data';
import type { MenuItem } from '../lib/staffTypes';

const FIELD =
  'min-h-10 w-full rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

const SECTIONS: { id: 'restaurant' | 'bar'; label: string }[] = [
  { id: 'restaurant', label: 'Restaurant' },
  { id: 'bar', label: 'Bar' },
];

// Bar & Restaurant staff maintain their own menu — add items, edit prices, hide/show.
export default function MenuManager() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<'restaurant' | 'bar'>('restaurant');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchMenuItems()
      .then(setItems)
      .catch((e) => setError(e.message ?? 'Failed to load menu'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const shown = items.filter((i) => i.section === section);

  const add = async () => {
    const price = Number(newPrice);
    if (!newName.trim() || !price || price <= 0) return;
    const err = await saveMenuItem({ name: newName, section, price });
    if (err) {
      setError(err);
      return;
    }
    setNewName('');
    setNewPrice('');
    load();
  };

  const saveEdit = async (item: MenuItem) => {
    const price = Number(editPrice);
    if (!editName.trim() || !price || price <= 0) return;
    const err = await saveMenuItem({ id: item.id, name: editName, section: item.section, price, active: item.active });
    setEditId(null);
    if (err) {
      setError(err);
      return;
    }
    load();
  };

  const toggleActive = async (item: MenuItem) => {
    const err = await saveMenuItem({ id: item.id, name: item.name, section: item.section, price: item.price, active: !item.active });
    if (err) setError(err);
    else load();
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
      <h3 className="font-display text-xl font-semibold">Menu</h3>

      <div className="flex w-fit rounded-xl bg-bark-soft p-0.5">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              section === s.id ? 'bg-sand-card text-bark shadow-sm' : 'text-bark-muted hover:text-bark'
            }`}
          >
            {s.label} ({items.filter((i) => i.section === s.id).length})
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          className={`${FIELD} flex-1`}
          placeholder={section === 'bar' ? 'New drink…' : 'New dish…'}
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
          onClick={add}
          className="min-h-10 rounded-xl bg-ochre px-3 text-sm font-semibold text-sand-card hover:bg-primary/90"
        >
          Add
        </button>
      </div>

      {error && <p className="rounded-xl bg-brick-chip px-3 py-2 text-sm font-semibold text-brick-ink">{error}</p>}

      <div className="flex max-h-[420px] flex-col divide-y divide-sand-line overflow-y-auto rounded-xl border border-sand-line">
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <span className="inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
          </div>
        ) : shown.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-bark-muted">
            {section === 'bar' ? 'No bar items yet — add drinks above' : 'No items'}
          </p>
        ) : (
          shown.map((item) =>
            editId === item.id ? (
              <div key={item.id} className="flex items-center gap-2 px-3 py-2">
                <input className={`${FIELD} flex-1`} value={editName} onChange={(e) => setEditName(e.target.value)} />
                <input className={`${FIELD} w-20`} inputMode="numeric" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
                <button type="button" onClick={() => saveEdit(item)} className="min-h-9 rounded-lg bg-ochre px-3 text-xs font-semibold text-sand-card">Save</button>
                <button type="button" onClick={() => setEditId(null)} className="min-h-9 rounded-lg bg-bark-soft px-3 text-xs font-semibold text-bark">✕</button>
              </div>
            ) : (
              <div key={item.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${item.active ? '' : 'opacity-50'}`}>
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="font-semibold">K{item.price.toLocaleString()}</span>
                <button
                  type="button"
                  onClick={() => { setEditId(item.id); setEditName(item.name); setEditPrice(String(item.price)); }}
                  className="min-h-8 rounded-lg bg-bark-soft px-2.5 text-xs font-semibold text-bark"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => toggleActive(item)}
                  className="min-h-8 rounded-lg bg-bark-soft px-2.5 text-xs font-semibold text-bark"
                >
                  {item.active ? 'Hide' : 'Show'}
                </button>
              </div>
            ),
          )
        )}
      </div>
    </section>
  );
}

interface Props {
  title: string;
  // Front-desk total for the period (same figure as the Total chip) plus
  // the payment-method breakdown behind it — computed from real payments,
  // not display records.
  total: number;
  payments: number;
  byMethod: { method: string; sum: number; count: number }[];
}

const METHOD_ORDER = ['Mobile money', 'Cash', 'Bank transfer'];

// Period financials: front-desk total + breakdown by payment method
export default function FinanceCard({ title, total, payments, byMethod }: Props) {
  const ordered = [...byMethod].sort((a, b) => {
    const ia = METHOD_ORDER.indexOf(a.method);
    const ib = METHOD_ORDER.indexOf(b.method);
    return (ia === -1 ? METHOD_ORDER.length : ia) - (ib === -1 ? METHOD_ORDER.length : ib);
  });

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-sand-line bg-sand-card p-4">
      <h4 className="text-sm font-semibold text-bark">{title}</h4>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="flex flex-col">
          <span className="text-xs text-bark">Total</span>
          <span className="font-display text-2xl font-semibold">K{total.toLocaleString()}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs text-bark">Payments</span>
          <span className="font-display text-2xl font-semibold">{payments}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {ordered.map((m) => (
          <span
            key={m.method}
            className="rounded-full bg-bark-soft px-3 py-1.5 text-xs font-semibold text-bark"
          >
            {m.method} · K{m.sum.toLocaleString()} ({m.count})
          </span>
        ))}
        {ordered.length === 0 && (
          <span className="text-xs text-bark">No payments recorded in this period</span>
        )}
      </div>
    </div>
  );
}

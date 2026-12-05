import { useState } from 'react';
import type { ServiceInvoice } from '../lib/staffTypes';

interface Props {
  invoice: ServiceInvoice;
  onClose: () => void;
}

export default function ServiceInvoiceModal({ invoice, onClose }: Props) {
  const [confirmPrint, setConfirmPrint] = useState(false);
  const issuedAt = new Date(invoice.issuedAt).toLocaleString('en-GB', {
    timeZone: 'Africa/Lusaka',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="service-invoice-overlay fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-bark/50 p-4"
      onClick={onClose}
    >
      <style>{`
        @media print {
          @page { margin: 16mm; }
          body * { visibility: hidden !important; }
          .service-invoice-print,
          .service-invoice-print * { visibility: visible !important; }
          .service-invoice-overlay {
            position: static !important;
            display: block !important;
            overflow: visible !important;
            padding: 0 !important;
            background: transparent !important;
          }
          .service-invoice-print {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            width: 100% !important;
            max-width: none !important;
            max-height: none !important;
            overflow: visible !important;
            border: 0 !important;
            box-shadow: none !important;
          }
          .service-invoice-actions { display: none !important; }
        }
      `}</style>
      <article
        className="service-invoice-print my-auto flex max-h-[92vh] w-full max-w-xl flex-col gap-5 overflow-y-auto rounded-2xl border border-sand-line bg-sand-card p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="border-b border-sand-line pb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ochre-ink">
            Nangoma Safari Lodge
          </p>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">{invoice.title} invoice</h2>
              <p className="mt-1 text-sm text-bark-muted">
                {{
                  activity: 'Activities',
                  event: 'Events & Conference',
                  restaurant: 'Restaurant',
                  bar: 'Bar',
                  sale: 'Reception Sale',
                }[invoice.category]}
                {invoice.room ? ` · Room ${invoice.room}` : ''}
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
              invoice.status === 'Paid'
                ? 'bg-savanna text-sand-card'
                : 'bg-ochre-chip text-ochre-ink'
            }`}>
              {invoice.status}
            </span>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-bark-muted">Invoice number</dt>
            <dd className="font-semibold">{invoice.invoice}</dd>
          </div>
          <div>
            <dt className="text-bark-muted">Issued</dt>
            <dd className="font-semibold">{issuedAt}</dd>
          </div>
          <div>
            <dt className="text-bark-muted">Billed to</dt>
            <dd className="font-semibold">{invoice.client}</dd>
          </div>
          <div>
            <dt className="text-bark-muted">Payment</dt>
            <dd className="font-semibold">{invoice.method}</dd>
          </div>
        </dl>

        <div className="overflow-hidden rounded-xl border border-sand-line">
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 bg-bark-soft px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-bark">
            <span>Description</span>
            <span>Qty</span>
            <span className="text-right">Amount</span>
          </div>
          {invoice.items.map((item, index) => (
            <div key={`${item.name}-${index}`} className="grid grid-cols-[1fr_auto_auto] gap-3 border-t border-sand-line px-3 py-2 text-sm">
              <span>{item.name}</span>
              <span>{item.qty}</span>
              <span className="text-right font-medium">K{(item.qty * item.price).toLocaleString()}</span>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-sand-line bg-bark-deep px-3 py-3 text-sand-card">
            <span className="font-semibold">Total</span>
            <span className="text-xl font-bold">K{invoice.total.toLocaleString()}</span>
          </div>
        </div>

        {invoice.notes && (
          <section className="rounded-xl border border-sand-line bg-sand p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-bark-muted">Notes</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-bark">{invoice.notes}</p>
          </section>
        )}

        <p className="text-center text-xs text-bark-muted">Thank you for visiting Nangoma Safari Lodge.</p>

        <div className="service-invoice-actions flex flex-col gap-2">
          {confirmPrint ? (
            <div className="rounded-xl border border-sand-line bg-sand p-3" role="alertdialog" aria-label="Confirm invoice printing">
              <p className="text-center text-sm font-semibold">Are you sure you want to proceed?</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 flex-1 rounded-xl bg-ochre px-4 text-sm font-semibold text-sand-card hover:bg-primary/90"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPrint(false)}
                  className="min-h-11 flex-1 rounded-xl bg-bark-soft px-4 text-sm font-semibold text-bark hover:bg-bark-off"
                >
                  No
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmPrint(true)}
                className="min-h-11 flex-1 rounded-xl bg-ochre px-4 text-sm font-semibold text-sand-card hover:bg-primary/90"
              >
                Print invoice
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-xl bg-bark-soft px-4 text-sm font-semibold text-bark hover:bg-bark-off"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </article>
    </div>
  );
}

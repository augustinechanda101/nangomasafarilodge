import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import FinanceView from '../components/FinanceView';
import { fetchRecords } from '../lib/data';
import type { BookingRecord } from '../lib/staffTypes';
import StaffHeader from '../components/StaffHeader';

export default function FinancePage() {
  const [records, setRecords] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRecords()
      .then(setRecords)
      .catch((e) => console.error('records fetch failed', e))
      .finally(() => setLoading(false));
  }, []);

  // Reception money only — food & drink is an independent till, so F&B
  // charge rows and FOOD/RST/BAR/POS walk-in sales are filtered out here.
  // (The Records archive and the Bar & Restaurant finance view still show them.)
  const receptionRecords = records.filter((r) => {
    if (r.kind === 'charge') return r.category !== 'restaurant' && r.category !== 'bar';
    if (r.kind === 'payment') return !/^(FOOD|RST|BAR|POS)-/.test(r.invoice);
    return true;
  });

  return (
    <div className="min-h-screen bg-sand font-sans text-bark">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-6 lg:px-8">
        <div className="flex items-center justify-between">
          <Link to="/reception" className="text-sm text-bark-muted hover:underline">← Back to Reception</Link>
        </div>
        <StaffHeader role="Reception — Finance" who="[Receptionist name]" />

        <div className="flex w-full flex-col gap-4">
          {loading ? (
            <div className="flex min-h-[20rem] items-center justify-center" aria-busy="true">
              <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-ochre border-t-transparent" />
            </div>
          ) : (
            <FinanceView records={receptionRecords} />
          )}
        </div>
      </div>
    </div>
  );
}

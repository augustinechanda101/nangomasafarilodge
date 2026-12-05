import { useState } from 'react';
import type { BarKind, GridBar, GridRoom } from '../lib/staffTypes';
import { blocksCoverDay } from '../lib/staffTypes';
import BookingDetailModal from './BookingDetailModal';

const BAR: Record<BarKind, string> = {
  checkedIn: 'bg-yellow-400 text-black',
  awaiting: 'bg-green-500 text-white',
  hold: 'bg-gray-500 text-white',
  overdue: 'bg-red-600 text-white',
  inspect: 'bg-red-600 text-white',
};

interface Props {
  rooms: GridRoom[];
  bars: GridBar[];
  canAct?: boolean;
  onAction?: (verb: string, bar: GridBar) => void;
  onRoomClick?: (roomNumber: number) => void;
  // Past-day view: show booking records only — no live states, no actions
  recordsOnly?: boolean;
  // The viewed calendar day (YYYY-MM-DD) — a dated block only shows its
  // state chip on days the block actually covers
  dayISO?: string;
}

// Compact one-day view: two rooms per row, each with its day bar
export default function CompactDayGrid({ rooms, bars, canAct, onAction, onRoomClick, recordsOnly, dayISO }: Props) {
  const today = new Date();
  const day = dayISO ?? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const [activeBar, setActiveBar] = useState<GridBar | null>(null);

  const barForRoom = (roomNumber: number) =>
    bars.find((b) => b.room === roomNumber);

  return (
    <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {rooms.map((r, i) => {
          const bar = barForRoom(i + 1);
          return (
            <div
              key={r.name}
              className="flex items-center gap-2 rounded-lg border border-sand-line bg-sand-card p-1.5"
            >
              <button
                type="button"
                onClick={() => onRoomClick?.(i + 1)}
                className="w-20 shrink-0 text-left hover:underline"
              >
                <span className="block text-xs font-semibold text-bark">{r.name}</span>
                <span className="block text-[9px] leading-tight text-bark-muted">{r.type}</span>
              </button>
              {bar ? (
                <button
                  type="button"
                  onClick={() => setActiveBar(bar)}
                  className={`min-w-0 flex-1 rounded px-2 py-1.5 text-left text-xs font-semibold ${BAR[bar.kind]}`}
                  title={`${bar.label}${(bar.extrasTotal ?? 0) > 0 ? ` · Extras K${(bar.extrasTotal ?? 0).toLocaleString()} · Owes K${(bar.extrasBalance ?? 0).toLocaleString()}` : ''}`}
                >
                  <span className="block truncate">{bar.label}</span>
                  {(bar.extrasTotal ?? 0) > 0 && (
                    <span className="block truncate text-[9px] opacity-90">
                      Extras K{bar.extrasTotal!.toLocaleString()}
                      {(bar.extrasBalance ?? 0) > 0
                        ? ` · owes K${bar.extrasBalance!.toLocaleString()}`
                        : ' · settled'}
                    </span>
                  )}
                </button>
              ) : recordsOnly ? (
                <div className="flex-1 truncate rounded bg-gray-100 px-2 py-1.5 text-xs font-semibold text-gray-500">
                  No record
                </div>
              ) : r.state !== 'Available' && (!r.blocks?.length || blocksCoverDay(r.blocks, day)) ? (
                <div className={`flex-1 truncate rounded px-2 py-1.5 text-xs font-semibold ${
                  r.state === 'hold' ? 'bg-gray-500 text-white'
                  : r.state === 'maintenance' ? 'bg-blue-600 text-white'
                  : 'bg-orange-500 text-white'
                }`}>
                  {r.state === 'hold' ? 'On hold' : r.state === 'maintenance' ? 'Maintenance' : 'Unavailable'}
                </div>
              ) : (
                <div className="flex-1 truncate rounded bg-green-100 px-2 py-1.5 text-xs font-semibold text-green-800">
                  Available
                </div>
              )}
            </div>
          );
        })}
      </div>

      {activeBar && (
        <BookingDetailModal
          bar={activeBar}
          rooms={rooms}
          mode="days"
          dayLabels={['Today']}
          allBars={bars}
          onSelectBar={setActiveBar}
          canAct={recordsOnly ? undefined : canAct}
          onAction={recordsOnly ? undefined : onAction}
          onClose={() => setActiveBar(null)}
        />
      )}
    </>
  );
}

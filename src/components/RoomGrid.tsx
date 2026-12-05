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

// Carousel slide: while set, the DAY columns of both windows render side by
// side in a 200% strip and swipe across — the room-names column stays put.
export interface GridSlide {
  dir: 'forward' | 'backward';
  animate: boolean;
  prevDays: string[];
  prevBars: GridBar[];
  prevStartDate?: string;
  onDone: () => void;
}

interface Props { days: string[]; rooms: GridRoom[]; bars: GridBar[]; onRoomClick?: (roomNumber: number) => void; onDayClick?: (dayIndex: number) => void; onDateChange?: (date: string) => void; zoomLevel?: number; canAct?: boolean; onAction?: (verb: string, bar: GridBar) => void; fill?: boolean; startDate?: string; slide?: GridSlide }

type Row = { kind: 'header'; label: string } | { kind: 'room'; room: GridRoom; roomIndex: number };

function isoOf(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export default function RoomGrid({ days, rooms, bars, onRoomClick, onDayClick, zoomLevel = 1, canAct, onAction, fill = false, startDate, slide }: Props) {
  const [active, setActive] = useState<{ bar: GridBar; bars: GridBar[]; labels: string[] } | null>(null);

  // Zoom levels: 1 = 7 days, 2 = 4 days, 3 = 2 days
  const numColumns = zoomLevel === 1 ? 7 : zoomLevel === 2 ? 4 : 2;

  // Build rows: insert a section header whenever the room's location changes
  const rows: Row[] = [];
  const rowIndexByRoom = new Map<number, number>(); // rooms[] index -> row position
  let lastLoc: string | undefined;
  rooms.forEach((r, i) => {
    if (r.location !== lastLoc && rooms.some((x) => x.location !== r.location)) {
      rows.push({ kind: 'header', label: r.location ?? 'Rooms' });
      lastLoc = r.location;
    }
    rowIndexByRoom.set(i, rows.length);
    rows.push({ kind: 'room', room: r, roomIndex: i });
  });

  const rowHeights = ['40px', ...rows.map((r) => (r.kind === 'header' ? '30px' : '54px'))];
  const gridRows = fill ? `40px repeat(${rows.length}, minmax(30px, 1fr))` : rowHeights.join(' ');

  // One panel of day columns. Bars/cells position by day offset — the room
  // column lives outside, so day column 0 is grid line 1 here.
  const renderDayPanel = (panelDays: string[], panelBars: GridBar[], panelStartDate?: string) => {
    const columnLabels = panelDays.slice(0, numColumns);
    const todayISO = isoOf(new Date());
    const startMs = panelStartDate ? new Date(panelStartDate + 'T00:00:00').getTime() : null;
    const colDate = (i: number): string | null =>
      startMs === null ? null : isoOf(new Date(startMs + i * 86_400_000));
    const isTodayCol = (i: number): boolean => {
      const d = colDate(i);
      return d !== null ? d === todayISO : i === 0;
    };
    const isPastCol = (i: number): boolean => {
      const d = colDate(i);
      return d !== null && d < todayISO;
    };

    return (
      <div
        className="grid h-full"
        style={{
          gridTemplateColumns: `repeat(${numColumns}, minmax(100px, 1fr))`,
          gridTemplateRows: gridRows,
        }}
      >
        {/* Column headers (top row) — clickable to open that day */}
        {columnLabels.map((label, i) => {
          const today = isTodayCol(i);
          const past = isPastCol(i);
          const headerCls = `flex items-center justify-center border-t text-xs ${
            today
              ? 'border-l-2 border-r-2 border-l-gray-900 border-r-gray-900 bg-ochre-chip text-ochre-ink font-semibold'
              : past
              ? 'border-r border-sand-line bg-gray-100 text-gray-400'
              : 'border-r border-sand-line text-bark-muted'
          }`;
          return onDayClick ? (
            <button
              key={label}
              type="button"
              onClick={() => onDayClick(i)}
              className={`${headerCls} cursor-pointer hover:bg-sand-line hover:text-bark`}
              title={`Open ${label}`}
            >
              {label}
            </button>
          ) : (
            <div key={label} className={headerCls}>
              {label}
            </div>
          );
        })}

        {/* Rows: header bands + room day cells */}
        {rows.map((row, rowIndex) => {
          if (row.kind === 'header') {
            return (
              <div
                key={`header-${row.label}`}
                className="border-t border-r border-sand-line bg-ochre-chip"
                style={{ gridArea: `${rowIndex + 2} / 1 / ${rowIndex + 2} / ${numColumns + 1}` }}
              />
            );
          }
          const r = row.room;
          const roomIndex = row.roomIndex;
          const isHighlighted = roomIndex % 2 === 0;
          return (
            <div key={r.name + (r.location ?? '')} style={{ display: 'contents' }}>
              {columnLabels.map((_, colIndex) => {
                const todayCol = isTodayCol(colIndex);
                const pastCol = isPastCol(colIndex);
                return (
                  <div
                    key={`${r.name}-${colIndex}`}
                    className={`border-t ${
                      todayCol
                        ? `border-l-2 border-r-2 border-l-gray-900 border-r-gray-900 ${isHighlighted ? 'bg-bark-soft' : 'bg-sand-card'}`
                        : pastCol
                        ? 'border-r border-sand-line bg-gray-100'
                        : `border-r ${isHighlighted ? 'bg-bark-soft' : 'bg-sand-card'}`
                    }`}
                    style={{ gridArea: `${rowIndex + 2} / ${colIndex + 1}` }}
                  />
                );
              })}
            </div>
          );
        })}

        {panelBars.map((b) => {
          const roomIndex = b.room - 1;
          const rowIndex = rowIndexByRoom.get(roomIndex);
          if (rowIndex === undefined || roomIndex < 0 || roomIndex >= rooms.length) return null;

          const startCol = Math.min(b.start, numColumns - 1);
          const endCol = Math.min(b.end, numColumns);

          if (startCol >= numColumns) return null;
          if (startCol >= endCol) return null;

          const [name, ...rest] = b.label.split('·');
          const detail = rest.join('·').trim();
          return (
            <div
              key={`${b.room}-${b.start}`}
              onClick={() => setActive({ bar: b, bars: panelBars, labels: columnLabels })}
              className={`flex cursor-pointer flex-col justify-center overflow-hidden whitespace-nowrap px-2 leading-tight ${BAR[b.kind]}`}
              style={{
                gridArea: `${rowIndex + 2} / ${startCol + 1} / ${rowIndex + 3} / ${endCol + 1}`,
              }}
              title={b.label}
            >
              <span className="text-xs font-semibold truncate">{name.trim()}</span>
              <span className="text-[9px] opacity-80 truncate">{detail}</span>
              {(b.extrasTotal ?? 0) > 0 && (
                <span className="text-[9px] font-semibold opacity-90 truncate">
                  Extras K{b.extrasTotal!.toLocaleString()}
                  {(b.extrasBalance ?? 0) > 0
                    ? ` · owes K${b.extrasBalance!.toLocaleString()}`
                    : ' · settled'}
                </span>
              )}
            </div>
          );
        })}

        {/* State banners: dated blocks clip to their window; rooms flagged
            before durations existed (no block rows) still span every column */}
        {rooms.map((r, i) => {
          const rowIndex = rowIndexByRoom.get(i);
          if (rowIndex === undefined) return null;
          const segments: { start: number; end: number; state: string }[] = [];
          if (r.blocks?.length) {
            for (const b of r.blocks) {
              let start = -1;
              let end = -1;
              for (let ci = 0; ci < numColumns; ci++) {
                const d = colDate(ci) ?? isoOf(new Date(Date.now() + ci * 86_400_000));
                if (blocksCoverDay([b], d)) {
                  if (start < 0) start = ci;
                  end = ci + 1;
                }
              }
              if (start >= 0) segments.push({ start, end, state: b.state });
            }
          } else if (r.state !== 'Available') {
            segments.push({ start: 0, end: numColumns, state: r.state });
          }
          return segments.map((seg, si) => {
            const cls =
              seg.state === 'hold' ? 'bg-gray-500 text-white'
              : seg.state === 'maintenance' ? 'bg-blue-600 text-white'
              : 'bg-orange-500 text-white';
            const label =
              seg.state === 'hold' ? 'On hold — awaiting payment'
              : seg.state === 'maintenance' ? 'Maintenance'
              : 'Unavailable';
            return (
              <div
                key={`state-${r.id ?? r.name}-${si}`}
                className={`flex items-center px-2 text-xs font-semibold ${cls}`}
                style={{ gridArea: `${rowIndex + 2} / ${seg.start + 1} / ${rowIndex + 3} / ${seg.end + 1}` }}
              >
                {label}
              </div>
            );
          });
        })}
      </div>
    );
  };

  return (
    <div className={fill ? 'flex h-full flex-col gap-3' : 'flex flex-col gap-3'}>
      <div className={fill ? 'flex min-h-0 flex-1' : 'flex'}>
        {/* Fixed room-names column — never slides */}
        <div
          className="grid w-[170px] shrink-0"
          style={{ gridTemplateColumns: '170px', gridTemplateRows: gridRows }}
        >
          {/* Top-left empty cell */}
          <div className="bg-bark-soft rounded-tl-lg" />
          {rows.map((row) => {
            if (row.kind === 'header') {
              return (
                <div
                  key={`header-${row.label}`}
                  className="flex items-center border-t border-l border-sand-line bg-ochre-chip px-2 text-[11px] font-semibold uppercase tracking-wide text-ochre-ink"
                >
                  {row.label}
                </div>
              );
            }
            const r = row.room;
            const roomIndex = row.roomIndex;
            const isHighlighted = roomIndex % 2 === 0;
            return (
              <div
                key={r.name + (r.location ?? '')}
                className={`flex flex-col items-start justify-center px-2 border-t border-l cursor-pointer hover:bg-sand-line transition-colors ${
                  isHighlighted ? 'bg-bark-soft text-bark' : 'bg-sand-card text-bark-muted'
                }`}
                onClick={() => onRoomClick?.(roomIndex + 1)}
              >
                <b className="text-sm">{r.name}</b>
                <span className="text-[11px] text-bark-muted">
                  {r.type}
                  {r.rate ? ` · K${r.rate.toLocaleString()}` : ''}
                </span>
              </div>
            );
          })}
        </div>

        {/* Day-columns viewport — only this part slides */}
        <div className={`min-w-0 flex-1 ${slide ? 'overflow-hidden' : 'overflow-x-auto'}`}>
          {slide ? (
            <div
              className="flex h-full w-[200%]"
              style={{
                transform: slide.dir === 'forward'
                  ? slide.animate ? 'translateX(-50%)' : 'translateX(0)'
                  : slide.animate ? 'translateX(0)' : 'translateX(-50%)',
                transitionProperty: slide.animate ? 'transform' : 'none',
                transitionDuration: '450ms',
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              onTransitionEnd={(e) => {
                if (e.target === e.currentTarget && e.propertyName === 'transform') slide.onDone();
              }}
            >
              {slide.dir === 'forward' ? (
                <>
                  <div className="w-1/2 shrink-0">{renderDayPanel(slide.prevDays, slide.prevBars, slide.prevStartDate)}</div>
                  <div className="w-1/2 shrink-0">{renderDayPanel(days, bars, startDate)}</div>
                </>
              ) : (
                <>
                  <div className="w-1/2 shrink-0">{renderDayPanel(days, bars, startDate)}</div>
                  <div className="w-1/2 shrink-0">{renderDayPanel(slide.prevDays, slide.prevBars, slide.prevStartDate)}</div>
                </>
              )}
            </div>
          ) : (
            renderDayPanel(days, bars, startDate)
          )}
        </div>
      </div>

      {active && (
        <BookingDetailModal
          bar={active.bar}
          rooms={rooms}
          mode="days"
          dayLabels={active.labels}
          allBars={active.bars}
          onSelectBar={(b) => setActive((a) => (a ? { ...a, bar: b } : a))}
          canAct={canAct}
          onAction={onAction}
          onClose={() => setActive(null)}
        />
      )}
    </div>
  );
}

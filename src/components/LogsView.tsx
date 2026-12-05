import type { LogEvent } from '../lib/staffTypes';

function localISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const FIELD =
  'min-h-10 rounded-xl border border-bark-field bg-sand-card px-3 text-sm text-bark focus-visible:outline focus-visible:outline-2 focus-visible:outline-ochre';

const TONE: Record<LogEvent['tone'], string> = {
  in: 'bg-savanna-chip text-savanna-ink',
  out: 'bg-brick-chip text-brick-ink',
  money: 'bg-ochre-chip text-ochre-ink',
  info: 'bg-bark-soft text-bark',
};

interface Props {
  date: string;
  onDateChange: (date: string) => void;
  logs: LogEvent[];
  loading?: boolean;
}

export default function LogsView({ date, onDateChange, logs, loading }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm text-bark-muted">
        Log date:
        <input
          type="date"
          value={date}
          max={localISO(new Date())}
          onChange={(e) => onDateChange(e.target.value)}
          className={FIELD}
        />
      </label>
      <div className="max-h-[28rem] overflow-y-auto">
        <div className="flex flex-col gap-2">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <span className="inline-block h-7 w-7 shrink-0 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
            </div>
          ) : logs.length === 0 ? (
            <p className="text-sm text-bark-muted">No activity logged on this date</p>
          ) : (
            logs.map((e, i) => {
              const m = e.text.match(/ — by (.+)$/);
              const text = m ? e.text.replace(/ — by .+$/, '') : e.text;
              const who = e.who ?? m?.[1];
              return (
                <div
                  key={`${e.time}-${i}`}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs ${TONE[e.tone]}`}
                >
                  <span className="w-14 shrink-0 font-semibold">{e.time}</span>
                  <span className="flex-1">{text}</span>
                  {who && (
                    <span className="shrink-0 rounded-full bg-sand-card px-2 py-0.5 text-[11px] font-semibold text-bark">
                      by {who}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

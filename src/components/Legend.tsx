// Shared color legend — one source of truth for what each color means
const ITEMS: [string, string][] = [
  ['bg-yellow-400 text-black', 'Checked in (in house)'],
  ['bg-green-500 text-white', 'Awaiting check-in'],
  ['bg-gray-500 text-white', 'Hold'],
  ['bg-red-600 text-white', 'Checkout due'],
  ['bg-blue-600 text-white', 'Maintenance'],
  ['bg-orange-500 text-white', 'Unavailable'],
];

export default function Legend() {
  return (
    <div className="flex flex-wrap gap-2">
      {ITEMS.map(([cls, label]) => (
        <span key={label} className={`rounded-sm px-2.5 py-1 text-xs font-semibold ${cls}`}>
          {label}
        </span>
      ))}
    </div>
  );
}

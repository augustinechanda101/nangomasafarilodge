import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './ui/button';

export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-[100] flex max-w-sm items-center gap-2 rounded-lg border border-sand-line bg-white p-3 shadow-lg sm:inset-x-auto sm:right-4"
    >
      <p className="flex-1 px-1 text-sm text-bark-deep">A new version of the app is available.</p>
      <Button size="sm" onClick={() => updateServiceWorker(true)}>
        <RefreshCw />
        Update
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => setNeedRefresh(false)}>
        <X />
      </Button>
    </div>
  );
}

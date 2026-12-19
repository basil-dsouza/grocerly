import { AlertTriangle, X } from 'lucide-react';
import { useSyncStatus } from '../hooks/useSyncStatus';

export function ConflictBanner() {
  const { conflicts, dismissConflict } = useSyncStatus();

  if (conflicts.length === 0) return null;

  return (
    <div className="space-y-2 px-4 pt-3 md:px-6" role="status" aria-live="polite" data-testid="conflict-banner">
      {conflicts.map((conflict) => (
        <div
          key={conflict.noticeId}
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 shadow-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-snug">{conflict.message}</p>
          </div>
          <button
            type="button"
            onClick={() => dismissConflict(conflict.noticeId)}
            className="shrink-0 rounded-lg p-1 text-amber-700 hover:bg-amber-100"
            aria-label="Dismiss conflict notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

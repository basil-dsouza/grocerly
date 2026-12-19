import { useEffect, useState } from 'react';
import { syncEngine, type SyncSnapshot } from '../offline/syncEngine';

export function useSyncStatus() {
  const [snapshot, setSnapshot] = useState<SyncSnapshot>(() => syncEngine.getSnapshot());

  useEffect(() => {
    const unsubscribe = syncEngine.subscribe(setSnapshot);
    return unsubscribe;
  }, []);

  return {
    ...snapshot,
    triggerSync: () => syncEngine.flush(),
    dismissConflict: (noticeId: string) => syncEngine.dismissConflict(noticeId),
    clearConflicts: () => syncEngine.clearConflicts(),
  };
}

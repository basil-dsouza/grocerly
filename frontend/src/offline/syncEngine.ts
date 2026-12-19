import { ApiError, isNetworkError } from '../api/client';
import { shoppingListsApi } from '../api/endpoints';
import type { ShoppingList, SyncConflict } from '../api/types';
import {
  applyOpToCachedList,
  countQueuedMutations,
  enqueueMutation,
  listQueuedMutations,
  removeQueuedMutation,
  type MutationOp,
  type NewMutationOp,
} from './db';

export interface SyncConflictNotice extends SyncConflict {
  noticeId: string;
  listId: string;
  timestamp: number;
}

export interface SyncSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  conflicts: SyncConflictNotice[];
}

type SyncListener = (snapshot: SyncSnapshot) => void;
type AfterSyncCallback = (touchedLists: Array<{ householdId: string; listId: string }>) => void;

class OfflineSyncEngine {
  private listeners = new Set<SyncListener>();
  private afterSyncCallbacks = new Set<AfterSyncCallback>();
  private initialized = false;
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isSyncing = false;
  private needsReflush = false;
  private pendingCount = 0;
  private conflicts: SyncConflictNotice[] = [];

  init(): () => void {
    if (this.initialized) {
      return () => undefined;
    }
    this.initialized = true;

    const handleOnline = () => {
      this.isOnline = true;
      this.emit();
      void this.flush();
    };

    const handleOffline = () => {
      this.isOnline = false;
      this.emit();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void this.refreshPendingCount().then(() => {
      if (this.isOnline && this.pendingCount > 0) {
        void this.flush();
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      this.initialized = false;
    };
  }

  getSnapshot(): SyncSnapshot {
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      pendingCount: this.pendingCount,
      conflicts: this.conflicts,
    };
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  onAfterSync(cb: AfterSyncCallback): () => void {
    this.afterSyncCallbacks.add(cb);
    return () => {
      this.afterSyncCallbacks.delete(cb);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  async refreshPendingCount(): Promise<number> {
    try {
      this.pendingCount = await countQueuedMutations();
      this.emit();
    } catch {
      // IndexedDB unavailable in restricted environments
    }
    return this.pendingCount;
  }

  dismissConflict(noticeId: string): void {
    this.conflicts = this.conflicts.filter((c) => c.noticeId !== noticeId);
    this.emit();
  }

  clearConflicts(): void {
    this.conflicts = [];
    this.emit();
  }

  private addConflict(listId: string, conflict: SyncConflict): void {
    const noticeId = `${conflict.code}:${listId}:${conflict.itemId}:${Date.now()}`;
    const alreadyExists = this.conflicts.some(
      (c) => c.listId === listId && c.itemId === conflict.itemId && c.code === conflict.code
    );
    if (alreadyExists) return;
    this.conflicts = [
      {
        ...conflict,
        noticeId,
        listId,
        timestamp: Date.now(),
      },
      ...this.conflicts,
    ];
    this.emit();
  }

  async enqueueAndApply(op: NewMutationOp): Promise<{
    op: MutationOp;
    updatedList?: ShoppingList;
  }> {
    const saved = await enqueueMutation(op);
    const updatedList = await applyOpToCachedList(saved);
    this.pendingCount = await countQueuedMutations();
    this.emit();

    if (this.isOnline) {
      void this.flush();
    }
    return { op: saved, updatedList };
  }

  async applyOverlayToList(list: ShoppingList): Promise<ShoppingList> {
    const ops = await listQueuedMutations();
    const relevant = ops.filter((op) => op.listId === list.listId);
    if (relevant.length === 0) return list;

    const items = { ...(list.items ?? {}) };
    for (const op of relevant) {
      if (op.type === 'SET_PURCHASED') {
        if (items[op.itemId]) {
          items[op.itemId] = {
            ...items[op.itemId],
            isPurchased: op.purchased,
            purchasedAt: op.purchased ? new Date(op.createdAt).toISOString() : null,
            updatedAt: new Date(op.createdAt).toISOString(),
          };
        }
      } else if (op.type === 'ADD_LIST_ITEM') {
        items[op.itemId] = {
          itemId: op.itemId,
          name: op.payload.name ?? items[op.itemId]?.name ?? 'Item',
          categoryId: op.payload.categoryId ?? null,
          categoryName: op.payload.categoryName ?? null,
          quantity: op.payload.quantity ?? null,
          notes: op.payload.notes ?? null,
          isPurchased: items[op.itemId]?.isPurchased ?? false,
          purchasedAt: items[op.itemId]?.purchasedAt ?? null,
          updatedAt: new Date(op.createdAt).toISOString(),
        };
      } else if (op.type === 'REMOVE_LIST_ITEM') {
        delete items[op.itemId];
      }
    }
    return { ...list, items };
  }

  async flush(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.isOnline = false;
      this.emit();
      return;
    }

    if (this.isSyncing) {
      this.needsReflush = true;
      return;
    }

    this.isSyncing = true;
    this.emit();

    const touched = new Map<string, { householdId: string; listId: string }>();

    try {
      const ops = await listQueuedMutations();
      for (const op of ops) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          this.isOnline = false;
          break;
        }

        try {
          await this.replayOp(op);
          await removeQueuedMutation(op.opId);
          touched.set(`${op.householdId}:${op.listId}`, {
            householdId: op.householdId,
            listId: op.listId,
          });
          this.pendingCount = await countQueuedMutations();
          this.emit();
        } catch (err) {
          if (isNetworkError(err)) {
            this.isOnline = false;
            break;
          }

          if (err instanceof ApiError) {
            if (err.status === 404 && op.type === 'REMOVE_LIST_ITEM') {
              await removeQueuedMutation(op.opId);
              touched.set(`${op.householdId}:${op.listId}`, {
                householdId: op.householdId,
                listId: op.listId,
              });
              continue;
            }
            if (err.status === 404 && op.type === 'SET_PURCHASED') {
              this.addConflict(op.listId, {
                code: 'ITEM_REMOVED',
                itemId: op.itemId,
                itemName: op.itemName ?? op.itemId,
                message: `Synced: '${op.itemName ?? 'Item'}' was removed by another member while you were offline.`,
              });
              await removeQueuedMutation(op.opId);
              touched.set(`${op.householdId}:${op.listId}`, {
                householdId: op.householdId,
                listId: op.listId,
              });
              continue;
            }
            if (err.status === 401) {
              // Stop flushing until re-authenticated
              break;
            }
            // Drop permanent client errors so queue doesn't jam
            if (err.status >= 400 && err.status < 500) {
              this.addConflict(op.listId, {
                code: err.code || `HTTP_${err.status}`,
                itemId: op.itemId,
                itemName: op.type === 'ADD_LIST_ITEM' ? op.payload.name : op.itemName,
                message: err.message || 'An offline change could not be applied.',
              });
              await removeQueuedMutation(op.opId);
              touched.set(`${op.householdId}:${op.listId}`, {
                householdId: op.householdId,
                listId: op.listId,
              });
              continue;
            }
          }
          // For 5xx server errors, stop FIFO and retry later
          break;
        }
      }
    } finally {
      this.pendingCount = await countQueuedMutations();
      this.isSyncing = false;
      this.emit();

      if (touched.size > 0) {
        const listArr = Array.from(touched.values());
        for (const cb of this.afterSyncCallbacks) {
          cb(listArr);
        }
      }

      if (this.needsReflush && this.isOnline) {
        this.needsReflush = false;
        void this.flush();
      } else {
        this.needsReflush = false;
      }
    }
  }

  private async replayOp(op: MutationOp): Promise<void> {
    if (op.type === 'SET_PURCHASED') {
      const res = await shoppingListsApi.setPurchased(
        op.householdId,
        op.listId,
        op.itemId,
        op.purchased,
        op.itemName
      );
      if (res?.conflict) {
        this.addConflict(op.listId, res.conflict);
      }
    } else if (op.type === 'ADD_LIST_ITEM') {
      await shoppingListsApi.upsertItem(op.householdId, op.listId, op.itemId, op.payload);
    } else if (op.type === 'REMOVE_LIST_ITEM') {
      await shoppingListsApi.removeItem(op.householdId, op.listId, op.itemId);
    }
  }
}

export const syncEngine = new OfflineSyncEngine();

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CatalogItem, ItemCategory, ShoppingList, Store } from '../api/types';

export interface CachedCatalogEntry {
  householdId: string;
  items: CatalogItem[];
  categories: ItemCategory[];
  updatedAt: number;
}

export type MutationOp =
  | {
      opId: string;
      seq: number;
      type: 'SET_PURCHASED';
      householdId: string;
      listId: string;
      itemId: string;
      purchased: boolean;
      itemName?: string;
      createdAt: number;
    }
  | {
      opId: string;
      seq: number;
      type: 'ADD_LIST_ITEM';
      householdId: string;
      listId: string;
      itemId: string;
      payload: {
        name?: string;
        categoryId?: string | null;
        categoryName?: string | null;
        quantity?: string | null;
        notes?: string | null;
      };
      createdAt: number;
    }
  | {
      opId: string;
      seq: number;
      type: 'REMOVE_LIST_ITEM';
      householdId: string;
      listId: string;
      itemId: string;
      itemName?: string;
      createdAt: number;
    };

export type NewMutationOp =
  | Omit<Extract<MutationOp, { type: 'SET_PURCHASED' }>, 'opId' | 'seq' | 'createdAt'>
  | Omit<Extract<MutationOp, { type: 'ADD_LIST_ITEM' }>, 'opId' | 'seq' | 'createdAt'>
  | Omit<Extract<MutationOp, { type: 'REMOVE_LIST_ITEM' }>, 'opId' | 'seq' | 'createdAt'>;

interface GrocerlyDB extends DBSchema {
  lists: {
    key: string;
    value: ShoppingList & { householdId: string; cachedAt: number };
    indexes: { 'by-household': string };
  };
  catalog: {
    key: string;
    value: CachedCatalogEntry;
  };
  stores: {
    key: string;
    value: Store & { cachedAt: number };
  };
  mutationQueue: {
    key: string;
    value: MutationOp;
    indexes: { 'by-seq': number };
  };
}

let dbPromise: Promise<IDBPDatabase<GrocerlyDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<GrocerlyDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GrocerlyDB>('grocerly-offline', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('lists')) {
          const listsStore = db.createObjectStore('lists', { keyPath: 'listId' });
          listsStore.createIndex('by-household', 'householdId');
        }
        if (!db.objectStoreNames.contains('catalog')) {
          db.createObjectStore('catalog', { keyPath: 'householdId' });
        }
        if (!db.objectStoreNames.contains('stores')) {
          db.createObjectStore('stores', { keyPath: 'storeId' });
        }
        if (!db.objectStoreNames.contains('mutationQueue')) {
          const queueStore = db.createObjectStore('mutationQueue', { keyPath: 'opId' });
          queueStore.createIndex('by-seq', 'seq');
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheShoppingList(householdId: string, list: ShoppingList): Promise<void> {
  const db = await getDb();
  await db.put('lists', {
    ...list,
    householdId,
    items: list.items ?? {},
    cachedAt: Date.now(),
  });
}

export async function cacheShoppingLists(
  householdId: string,
  lists: ShoppingList[],
  status?: 'ACTIVE' | 'ARCHIVED'
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('lists', 'readwrite');
  const existing = await tx.store.index('by-household').getAll(householdId);
  const incomingIds = new Set(lists.map((l) => l.listId));

  // Remove stale entries for this household/status that no longer exist on the server
  for (const row of existing) {
    if ((!status || row.status === status) && !incomingIds.has(row.listId)) {
      await tx.store.delete(row.listId);
    }
  }

  for (const list of lists) {
    await tx.store.put({
      ...list,
      householdId,
      items: list.items ?? {},
      cachedAt: Date.now(),
    });
  }
  await tx.done;
}

export async function getCachedShoppingList(listId: string): Promise<ShoppingList | undefined> {
  const db = await getDb();
  const row = await db.get('lists', listId);
  return row ? { ...row, items: row.items ?? {} } : undefined;
}

export async function getCachedShoppingLists(
  householdId: string,
  status?: 'ACTIVE' | 'ARCHIVED'
): Promise<ShoppingList[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('lists', 'by-household', householdId);
  return rows
    .filter((row) => !status || row.status === status)
    .map((row) => ({ ...row, items: row.items ?? {} }));
}

export async function deleteCachedShoppingList(listId: string): Promise<void> {
  const db = await getDb();
  await db.delete('lists', listId);
}

export async function cacheCatalog(
  householdId: string,
  items: CatalogItem[],
  categories: ItemCategory[]
): Promise<void> {
  const db = await getDb();
  await db.put('catalog', {
    householdId,
    items,
    categories,
    updatedAt: Date.now(),
  });
}

export async function getCachedCatalog(householdId: string): Promise<CachedCatalogEntry | undefined> {
  const db = await getDb();
  return db.get('catalog', householdId);
}

export async function cacheStores(stores: Store[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('stores', 'readwrite');
  await tx.store.clear();
  for (const store of stores) {
    await tx.store.put({
      ...store,
      aisleDirectory: store.aisleDirectory ?? {},
      cachedAt: Date.now(),
    });
  }
  await tx.done;
}

export async function getCachedStores(): Promise<Store[]> {
  const db = await getDb();
  const rows = await db.getAll('stores');
  return rows.map((row) => ({
    storeId: row.storeId,
    name: row.name,
    ownerUserId: row.ownerUserId,
    householdId: row.householdId,
    isPublic: row.isPublic,
    aisleDirectory: row.aisleDirectory ?? {},
  }));
}

let seqCounter = Date.now() * 1000;
function nextSeq(): number {
  const now = Date.now() * 1000;
  seqCounter = now > seqCounter ? now : seqCounter + 1;
  return seqCounter;
}

export async function enqueueMutation(op: NewMutationOp): Promise<MutationOp> {
  const db = await getDb();
  const record: MutationOp = {
    ...op,
    opId:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    seq: nextSeq(),
    createdAt: Date.now(),
  } as MutationOp;
  await db.put('mutationQueue', record);
  return record;
}

export async function listQueuedMutations(): Promise<MutationOp[]> {
  const db = await getDb();
  return db.getAllFromIndex('mutationQueue', 'by-seq');
}

export async function removeQueuedMutation(opId: string): Promise<void> {
  const db = await getDb();
  await db.delete('mutationQueue', opId);
}

export async function countQueuedMutations(): Promise<number> {
  const db = await getDb();
  return db.count('mutationQueue');
}

export async function applyOpToCachedList(op: MutationOp): Promise<ShoppingList | undefined> {
  const db = await getDb();
  const existing = await db.get('lists', op.listId);
  if (!existing) return undefined;

  const items = { ...(existing.items ?? {}) };
  const nowIso = new Date().toISOString();

  if (op.type === 'SET_PURCHASED') {
    const current = items[op.itemId];
    if (current) {
      items[op.itemId] = {
        ...current,
        isPurchased: op.purchased,
        purchasedAt: op.purchased ? nowIso : null,
        updatedAt: nowIso,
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
      updatedAt: nowIso,
    };
  } else if (op.type === 'REMOVE_LIST_ITEM') {
    delete items[op.itemId];
  }

  const updated = {
    ...existing,
    items,
    cachedAt: Date.now(),
  };
  await db.put('lists', updated);
  return updated;
}

export async function clearOfflineDb(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['lists', 'catalog', 'stores', 'mutationQueue'], 'readwrite');
  await Promise.all([
    tx.objectStore('lists').clear(),
    tx.objectStore('catalog').clear(),
    tx.objectStore('stores').clear(),
    tx.objectStore('mutationQueue').clear(),
  ]);
  await tx.done;
}

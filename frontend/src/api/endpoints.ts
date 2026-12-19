import { apiRequest } from './client';
import type {
  AisleEntry,
  AuthUser,
  CatalogItem,
  HouseholdDetail,
  HouseholdRole,
  HouseholdSummary,
  ItemCategory,
  PantryItem,
  SetPurchasedResponse,
  ShoppingList,
  ShoppingListStatus,
  Store,
} from './types';

function normalizeList(list: ShoppingList): ShoppingList {
  return {
    ...list,
    items: list.items ?? {},
  };
}

function normalizeStore(store: Store): Store {
  const normalizedAisles: Record<string, AisleEntry> = {};
  for (const [category, entry] of Object.entries(store.aisleDirectory ?? {})) {
    const raw = entry as AisleEntry & { excluded?: boolean };
    normalizedAisles[category] = {
      aisleLabel: raw.aisleLabel ?? '',
      sortOrder: raw.sortOrder ?? 0,
      isExcluded: Boolean(raw.isExcluded ?? raw.excluded),
    };
  }
  return {
    ...store,
    aisleDirectory: normalizedAisles,
  };
}

function normalizePantryItem(item: PantryItem): PantryItem {
  const raw = item as PantryItem & { isRequiredForPurchase?: boolean };
  return {
    ...raw,
    requiredForPurchase: Boolean(raw.requiredForPurchase ?? raw.isRequiredForPurchase),
  };
}

export const authApi = {
  me: () => apiRequest<AuthUser>('/api/auth/me'),
  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
};

export const householdsApi = {
  list: () => apiRequest<HouseholdSummary[]>('/api/households'),
  create: (name: string) =>
    apiRequest<HouseholdDetail>('/api/households', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  get: (hhId: string) => apiRequest<HouseholdDetail>(`/api/households/${encodeURIComponent(hhId)}`),
  rename: (hhId: string, name: string) =>
    apiRequest<HouseholdDetail>(`/api/households/${encodeURIComponent(hhId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  remove: (hhId: string) =>
    apiRequest<void>(`/api/households/${encodeURIComponent(hhId)}`, {
      method: 'DELETE',
    }),
  inviteMember: (hhId: string, email: string, role: HouseholdRole) =>
    apiRequest<HouseholdDetail>(`/api/households/${encodeURIComponent(hhId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    }),
  updateMemberRole: (hhId: string, memberUserId: string, role: HouseholdRole) =>
    apiRequest<HouseholdDetail>(
      `/api/households/${encodeURIComponent(hhId)}/members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }
    ),
  removeMember: (hhId: string, memberUserId: string) =>
    apiRequest<HouseholdDetail>(
      `/api/households/${encodeURIComponent(hhId)}/members/${encodeURIComponent(memberUserId)}`,
      { method: 'DELETE' }
    ),
};

export const catalogApi = {
  list: (hhId: string, includeDeleted = false) =>
    apiRequest<CatalogItem[]>(
      `/api/households/${encodeURIComponent(hhId)}/catalog?includeDeleted=${includeDeleted}`
    ),
  create: (
    hhId: string,
    payload: {
      name: string;
      categoryId?: string | null;
      categoryName?: string | null;
      defaultNotes?: string | null;
    }
  ) =>
    apiRequest<CatalogItem>(`/api/households/${encodeURIComponent(hhId)}/catalog`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (
    hhId: string,
    itemId: string,
    payload: {
      name: string;
      categoryId?: string | null;
      categoryName?: string | null;
      defaultNotes?: string | null;
    }
  ) =>
    apiRequest<CatalogItem>(
      `/api/households/${encodeURIComponent(hhId)}/catalog/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),
  softDelete: (hhId: string, itemId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/catalog/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    ),
  listCategories: (hhId: string) =>
    apiRequest<ItemCategory[]>(`/api/households/${encodeURIComponent(hhId)}/categories`),
  createCategory: (hhId: string, name: string) =>
    apiRequest<ItemCategory>(`/api/households/${encodeURIComponent(hhId)}/categories`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (hhId: string, categoryId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/categories/${encodeURIComponent(categoryId)}`,
      { method: 'DELETE' }
    ),
};

export const storesApi = {
  list: async () => {
    const stores = await apiRequest<Store[]>('/api/stores');
    return stores.map(normalizeStore);
  },
  create: async (payload: {
    name: string;
    householdId?: string | null;
    isPublic: boolean;
    aisleDirectory: Record<string, AisleEntry>;
  }) => {
    const store = await apiRequest<Store>('/api/stores', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeStore(store);
  },
  update: async (
    storeId: string,
    payload: {
      name: string;
      isPublic: boolean;
      aisleDirectory: Record<string, AisleEntry>;
    }
  ) => {
    const store = await apiRequest<Store>(`/api/stores/${encodeURIComponent(storeId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return normalizeStore(store);
  },
  remove: (storeId: string) =>
    apiRequest<void>(`/api/stores/${encodeURIComponent(storeId)}`, { method: 'DELETE' }),
  attach: (hhId: string, storeId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/stores/${encodeURIComponent(storeId)}/attach`,
      { method: 'POST' }
    ),
  detach: (hhId: string, storeId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/stores/${encodeURIComponent(storeId)}/attach`,
      { method: 'DELETE' }
    ),
};

export const shoppingListsApi = {
  list: async (hhId: string, status?: ShoppingListStatus) => {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    const lists = await apiRequest<ShoppingList[]>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists${query}`
    );
    return lists.map(normalizeList);
  },
  get: async (hhId: string, listId: string) => {
    const list = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}`
    );
    return normalizeList(list);
  },
  create: async (hhId: string, payload: { name?: string; targetStoreId?: string | null }) => {
    const list = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return normalizeList(list);
  },
  update: async (
    hhId: string,
    listId: string,
    payload: { name?: string; targetStoreId?: string | null }
  ) => {
    const list = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    return normalizeList(list);
  },
  remove: (hhId: string, listId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}`,
      { method: 'DELETE' }
    ),
  addItem: async (
    hhId: string,
    listId: string,
    payload: {
      itemId?: string;
      name?: string;
      categoryId?: string | null;
      categoryName?: string | null;
      quantity?: string | null;
      notes?: string | null;
    }
  ) => {
    const res = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/items`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return res ? normalizeList(res) : undefined;
  },
  upsertItem: async (
    hhId: string,
    listId: string,
    itemId: string,
    payload: {
      name?: string;
      categoryId?: string | null;
      categoryName?: string | null;
      quantity?: string | null;
      notes?: string | null;
    }
  ) => {
    const res = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    return res ? normalizeList(res) : undefined;
  },
  setPurchased: (
    hhId: string,
    listId: string,
    itemId: string,
    purchased: boolean,
    itemName?: string
  ) =>
    apiRequest<SetPurchasedResponse>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}/purchased`,
      {
        method: 'PUT',
        body: JSON.stringify({ purchased, itemName }),
      }
    ),
  removeItem: (hhId: string, listId: string, itemId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    ),
  complete: async (
    hhId: string,
    listId: string,
    payload: { clearReplenishmentFlags: boolean; addPurchasedAsStaples: boolean }
  ) => {
    const res = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/complete`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return res ? normalizeList(res) : undefined;
  },
  clone: async (hhId: string, listId: string, name?: string) => {
    const list = await apiRequest<ShoppingList>(
      `/api/households/${encodeURIComponent(hhId)}/shopping-lists/${encodeURIComponent(listId)}/clone`,
      {
        method: 'POST',
        body: JSON.stringify(name ? { name } : {}),
      }
    );
    return normalizeList(list);
  },
};

export const pantryApi = {
  list: async (hhId: string) => {
    const items = await apiRequest<PantryItem[]>(`/api/households/${encodeURIComponent(hhId)}/pantry`);
    return items.map(normalizePantryItem);
  },
  add: async (
    hhId: string,
    payload: {
      itemId?: string;
      name?: string;
      categoryId?: string | null;
      categoryName?: string | null;
      notes?: string | null;
      requiredForPurchase?: boolean;
    }
  ) => {
    const item = await apiRequest<PantryItem>(`/api/households/${encodeURIComponent(hhId)}/pantry`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizePantryItem(item);
  },
  update: async (
    hhId: string,
    itemId: string,
    payload: { requiredForPurchase: boolean; notes?: string | null }
  ) => {
    const item = await apiRequest<PantryItem>(
      `/api/households/${encodeURIComponent(hhId)}/pantry/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    return normalizePantryItem(item);
  },
  remove: (hhId: string, itemId: string) =>
    apiRequest<void>(
      `/api/households/${encodeURIComponent(hhId)}/pantry/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    ),
  push: (hhId: string, payload: { targetListId: string; itemIds?: string[] }) =>
    apiRequest<unknown>(`/api/households/${encodeURIComponent(hhId)}/pantry/push`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

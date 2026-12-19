import { useQuery } from '@tanstack/react-query';
import { isNetworkError } from '../api/client';
import {
  catalogApi,
  householdsApi,
  pantryApi,
  shoppingListsApi,
  storesApi,
} from '../api/endpoints';
import type {
  CatalogItem,
  HouseholdDetail,
  ItemCategory,
  PantryItem,
  ShoppingList,
  ShoppingListStatus,
  Store,
} from '../api/types';
import {
  cacheCatalog,
  cacheShoppingList,
  cacheShoppingLists,
  cacheStores,
  getCachedCatalog,
  getCachedShoppingList,
  getCachedShoppingLists,
  getCachedStores,
} from '../offline/db';
import { syncEngine } from '../offline/syncEngine';

export const queryKeys = {
  households: ['households'] as const,
  householdDetail: (hhId: string) => ['household', hhId] as const,
  shoppingLists: (hhId: string, status: ShoppingListStatus) =>
    ['shoppingLists', hhId, status] as const,
  shoppingList: (hhId: string, listId: string) => ['shoppingList', hhId, listId] as const,
  catalog: (hhId: string, includeDeleted = false) =>
    ['catalog', hhId, includeDeleted] as const,
  categories: (hhId: string) => ['categories', hhId] as const,
  stores: ['stores'] as const,
  pantry: (hhId: string) => ['pantry', hhId] as const,
};

export function useHouseholdDetailQuery(hhId: string | null) {
  return useQuery<HouseholdDetail>({
    queryKey: queryKeys.householdDetail(hhId ?? ''),
    enabled: Boolean(hhId),
    queryFn: () => householdsApi.get(hhId!),
  });
}

export function useShoppingListsQuery(hhId: string | null, status: ShoppingListStatus) {
  return useQuery<ShoppingList[]>({
    queryKey: queryKeys.shoppingLists(hhId ?? '', status),
    enabled: Boolean(hhId),
    networkMode: 'always',
    queryFn: async () => {
      try {
        const lists = await shoppingListsApi.list(hhId!, status);
        await cacheShoppingLists(hhId!, lists, status).catch(() => undefined);
        const withOverlay = await Promise.all(
          lists.map((l) => syncEngine.applyOverlayToList(l))
        );
        return withOverlay;
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await getCachedShoppingLists(hhId!, status);
          return Promise.all(cached.map((l) => syncEngine.applyOverlayToList(l)));
        }
        throw err;
      }
    },
  });
}

export function useShoppingListQuery(hhId: string | null, listId: string | undefined) {
  return useQuery<ShoppingList>({
    queryKey: queryKeys.shoppingList(hhId ?? '', listId ?? ''),
    enabled: Boolean(hhId && listId),
    networkMode: 'always',
    queryFn: async () => {
      try {
        const list = await shoppingListsApi.get(hhId!, listId!);
        await cacheShoppingList(hhId!, list).catch(() => undefined);
        return syncEngine.applyOverlayToList(list);
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await getCachedShoppingList(listId!);
          if (cached) {
            return syncEngine.applyOverlayToList(cached);
          }
        }
        throw err;
      }
    },
  });
}

export function useCatalogQuery(hhId: string | null, includeDeleted = false) {
  return useQuery<CatalogItem[]>({
    queryKey: queryKeys.catalog(hhId ?? '', includeDeleted),
    enabled: Boolean(hhId),
    networkMode: 'always',
    queryFn: async () => {
      try {
        const items = await catalogApi.list(hhId!, includeDeleted);
        if (!includeDeleted) {
          const existing = await getCachedCatalog(hhId!).catch(() => undefined);
          await cacheCatalog(hhId!, items, existing?.categories ?? []).catch(() => undefined);
        }
        return items;
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await getCachedCatalog(hhId!);
          if (cached) return cached.items;
        }
        throw err;
      }
    },
  });
}

export function useCategoriesQuery(hhId: string | null) {
  return useQuery<ItemCategory[]>({
    queryKey: queryKeys.categories(hhId ?? ''),
    enabled: Boolean(hhId),
    networkMode: 'always',
    queryFn: async () => {
      try {
        const categories = await catalogApi.listCategories(hhId!);
        const existing = await getCachedCatalog(hhId!).catch(() => undefined);
        await cacheCatalog(hhId!, existing?.items ?? [], categories).catch(() => undefined);
        return categories;
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await getCachedCatalog(hhId!);
          if (cached) return cached.categories;
        }
        throw err;
      }
    },
  });
}

export function useStoresQuery(enabled = true) {
  return useQuery<Store[]>({
    queryKey: queryKeys.stores,
    enabled,
    networkMode: 'always',
    queryFn: async () => {
      try {
        const stores = await storesApi.list();
        await cacheStores(stores).catch(() => undefined);
        return stores;
      } catch (err) {
        if (isNetworkError(err)) {
          return getCachedStores();
        }
        throw err;
      }
    },
  });
}

export function usePantryQuery(hhId: string | null) {
  return useQuery<PantryItem[]>({
    queryKey: queryKeys.pantry(hhId ?? ''),
    enabled: Boolean(hhId),
    queryFn: () => pantryApi.list(hhId!),
  });
}

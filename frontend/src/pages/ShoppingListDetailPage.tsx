import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  MapPinOff,
  Plus,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import { catalogApi, shoppingListsApi } from '../api/endpoints';
import type { AisleEntry, ShoppingList, ShoppingListItem, Store } from '../api/types';
import { useHousehold } from '../hooks/useHousehold';
import {
  queryKeys,
  useCatalogQuery,
  useCategoriesQuery,
  useShoppingListQuery,
  useStoresQuery,
} from '../hooks/useQueries';
import { syncEngine } from '../offline/syncEngine';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

type GroupMode = 'STORE' | 'CATEGORY' | 'NAME';

interface ItemGroup {
  key: string;
  label: string;
  sortOrder: number;
  kind: 'aisle' | 'unmapped' | 'excluded' | 'category' | 'flat';
  items: ShoppingListItem[];
}

function findAisleEntry(store: Store, categoryName: string | null | undefined): AisleEntry | undefined {
  if (!categoryName) return undefined;
  const dir = store.aisleDirectory ?? {};
  if (dir[categoryName]) return dir[categoryName];
  const lower = categoryName.trim().toLowerCase();
  for (const [k, v] of Object.entries(dir)) {
    if (k.trim().toLowerCase() === lower) return v;
  }
  return undefined;
}

function groupUnpurchasedItems(
  items: ShoppingListItem[],
  mode: GroupMode,
  store: Store | undefined
): ItemGroup[] {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));

  if (mode === 'NAME') {
    return sorted.length > 0
      ? [{ key: 'all', label: 'Items', sortOrder: 0, kind: 'flat', items: sorted }]
      : [];
  }

  if (mode === 'CATEGORY' || (mode === 'STORE' && !store)) {
    const byCat = new Map<string, ShoppingListItem[]>();
    for (const item of sorted) {
      const cat = item.categoryName?.trim() || 'Unmapped / Other';
      const arr = byCat.get(cat) ?? [];
      arr.push(item);
      byCat.set(cat, arr);
    }
    return Array.from(byCat.entries())
      .sort(([a], [b]) => {
        if (a === 'Unmapped / Other') return 1;
        if (b === 'Unmapped / Other') return -1;
        return a.localeCompare(b);
      })
      .map(([cat, list], idx) => ({
        key: `cat:${cat}`,
        label: cat,
        sortOrder: idx,
        kind: cat === 'Unmapped / Other' ? 'unmapped' : 'category',
        items: list,
      }));
  }

  // Store Layout mode with a selected store
  const aisleMap = new Map<string, ItemGroup>();
  const unmapped: ShoppingListItem[] = [];
  const excluded: ShoppingListItem[] = [];

  for (const item of sorted) {
    const entry = findAisleEntry(store!, item.categoryName);
    if (!entry) {
      // Incomplete store data rule: missing category MUST appear in Unmapped / Other, NEVER as excluded.
      unmapped.push(item);
    } else if (entry.isExcluded === true) {
      // ONLY explicit isExcluded === true goes to "Not stocked at <Store>"
      excluded.push(item);
    } else {
      const aisleLabel = entry.aisleLabel?.trim() || item.categoryName?.trim() || 'Aisle';
      const key = `aisle:${entry.sortOrder}:${aisleLabel}`;
      const existing = aisleMap.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        aisleMap.set(key, {
          key,
          label: aisleLabel,
          sortOrder: entry.sortOrder ?? 999,
          kind: 'aisle',
          items: [item],
        });
      }
    }
  }

  const groups = Array.from(aisleMap.values()).sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.label.localeCompare(b.label);
  });

  if (unmapped.length > 0) {
    groups.push({
      key: 'unmapped',
      label: 'Unmapped / Other',
      sortOrder: 9000,
      kind: 'unmapped',
      items: unmapped,
    });
  }

  if (excluded.length > 0) {
    groups.push({
      key: 'excluded',
      label: `Not stocked at ${store!.name}`,
      sortOrder: 9999,
      kind: 'excluded',
      items: excluded,
    });
  }

  return groups;
}

export function ShoppingListDetailPage() {
  const { listId } = useParams<{ listId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { activeHousehold, activeHouseholdId, canManage } = useHousehold();

  const listQuery = useShoppingListQuery(activeHouseholdId, listId);
  const catalogQuery = useCatalogQuery(activeHouseholdId, false);
  const categoriesQuery = useCategoriesQuery(activeHouseholdId);
  const storesQuery = useStoresQuery(Boolean(activeHouseholdId));

  const [groupMode, setGroupMode] = useState<GroupMode>('STORE');
  const [purchasedExpanded, setPurchasedExpanded] = useState(true);

  // Add item form state
  const [itemQuery, setItemQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [addingItem, setAddingItem] = useState(false);

  // Archive modal state
  const [completeOpen, setCompleteOpen] = useState(false);
  const [clearReplenishment, setClearReplenishment] = useState(true);
  const [addPurchasedAsStaples, setAddPurchasedAsStaples] = useState(false);

  // Clone modal
  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneName, setCloneName] = useState('');

  const list = listQuery.data;
  const isArchived = list?.status === 'ARCHIVED';
  const canEdit = canManage && !isArchived;

  const attachedStores = useMemo(() => {
    const ids = new Set(activeHousehold?.attachedStoreIds ?? []);
    return (storesQuery.data ?? []).filter((s) => ids.has(s.storeId));
  }, [storesQuery.data, activeHousehold]);

  const otherStores = useMemo(() => {
    const ids = new Set(activeHousehold?.attachedStoreIds ?? []);
    return (storesQuery.data ?? []).filter((s) => !ids.has(s.storeId));
  }, [storesQuery.data, activeHousehold]);

  const selectedStore = useMemo(
    () => (storesQuery.data ?? []).find((s) => s.storeId === list?.targetStoreId),
    [storesQuery.data, list?.targetStoreId]
  );

  const allItems = useMemo(() => Object.values(list?.items ?? {}), [list?.items]);
  const unpurchasedItems = useMemo(() => allItems.filter((i) => !i.isPurchased), [allItems]);
  const purchasedItems = useMemo(
    () =>
      allItems
        .filter((i) => i.isPurchased)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allItems]
  );

  const groupedUnpurchased = useMemo(
    () => groupUnpurchasedItems(unpurchasedItems, groupMode, selectedStore),
    [unpurchasedItems, groupMode, selectedStore]
  );

  const existingItemIds = useMemo(() => new Set(allItems.map((i) => i.itemId)), [allItems]);

  const suggestions = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    const pool = (catalogQuery.data ?? []).filter(
      (item) => !item.isDeleted && !existingItemIds.has(item.itemId)
    );
    if (!q) return pool.slice(0, 6);
    return pool.filter((item) => item.name.toLowerCase().includes(q)).slice(0, 8);
  }, [catalogQuery.data, itemQuery, existingItemIds]);

  const exactCatalogMatch = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return undefined;
    return (catalogQuery.data ?? []).find(
      (i) => !i.isDeleted && i.name.trim().toLowerCase() === q
    );
  }, [catalogQuery.data, itemQuery]);

  const updateStoreMutation = useMutation({
    mutationFn: (targetStoreId: string | null) =>
      shoppingListsApi.update(activeHouseholdId!, listId!, { targetStoreId }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.shoppingList(activeHouseholdId!, listId!), updated);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Could not change store', 'error');
    },
  });

  const completeMutation = useMutation({
    mutationFn: () =>
      shoppingListsApi.complete(activeHouseholdId!, listId!, {
        clearReplenishmentFlags: clearReplenishment,
        addPurchasedAsStaples,
      }),
    onSuccess: () => {
      setCompleteOpen(false);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingList(activeHouseholdId!, listId!),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ARCHIVED'),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pantry(activeHouseholdId!) });
      showToast('Shopping list completed & archived', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to complete list', 'error');
    },
  });

  const cloneMutation = useMutation({
    mutationFn: (name?: string) => shoppingListsApi.clone(activeHouseholdId!, listId!, name),
    onSuccess: (cloned) => {
      setCloneOpen(false);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
      showToast(`Cloned to "${cloned.name}"`, 'success');
      navigate(`/lists/${cloned.listId}`);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to clone list', 'error');
    },
  });

  const handleTogglePurchased = async (item: ShoppingListItem) => {
    if (!activeHouseholdId || !listId || isArchived) return;
    const next = !item.isPurchased;
    const cacheKey = queryKeys.shoppingList(activeHouseholdId, listId);

    // Immediate optimistic UI update in React Query cache
    queryClient.setQueryData<ShoppingList>(cacheKey, (prev) => {
      if (!prev) return prev;
      const existing = prev.items[item.itemId];
      if (!existing) return prev;
      return {
        ...prev,
        items: {
          ...prev.items,
          [item.itemId]: {
            ...existing,
            isPurchased: next,
            purchasedAt: next ? new Date().toISOString() : null,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });

    await syncEngine.enqueueAndApply({
      type: 'SET_PURCHASED',
      householdId: activeHouseholdId,
      listId,
      itemId: item.itemId,
      purchased: next,
      itemName: item.name,
    });
  };

  const handleRemoveItem = async (item: ShoppingListItem) => {
    if (!activeHouseholdId || !listId || !canEdit) return;
    const cacheKey = queryKeys.shoppingList(activeHouseholdId, listId);

    queryClient.setQueryData<ShoppingList>(cacheKey, (prev) => {
      if (!prev) return prev;
      const nextItems = { ...prev.items };
      delete nextItems[item.itemId];
      return { ...prev, items: nextItems };
    });

    await syncEngine.enqueueAndApply({
      type: 'REMOVE_LIST_ITEM',
      householdId: activeHouseholdId,
      listId,
      itemId: item.itemId,
      itemName: item.name,
    });
    showToast(`Removed "${item.name}" from list`, 'info');
  };

  const handleAddCatalogItem = async (
    itemId: string,
    name: string,
    categoryId: string | null,
    categoryName: string | null,
    defaultNotes?: string | null
  ) => {
    if (!activeHouseholdId || !listId || !canEdit) return;
    if (existingItemIds.has(itemId)) {
      showToast(`"${name}" is already on this list`, 'info');
      return;
    }

    const cacheKey = queryKeys.shoppingList(activeHouseholdId, listId);
    const qty = quantity.trim() || null;
    const nts = notes.trim() || defaultNotes || null;

    queryClient.setQueryData<ShoppingList>(cacheKey, (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: {
          ...prev.items,
          [itemId]: {
            itemId,
            name,
            categoryId,
            categoryName,
            quantity: qty,
            notes: nts,
            isPurchased: false,
            purchasedAt: null,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });

    await syncEngine.enqueueAndApply({
      type: 'ADD_LIST_ITEM',
      householdId: activeHouseholdId,
      listId,
      itemId,
      payload: {
        name,
        categoryId,
        categoryName,
        quantity: qty,
        notes: nts,
      },
    });

    setItemQuery('');
    setQuantity('');
    setNotes('');
    setSelectedCategoryId('');
    setNewCategoryName('');
    setShowSuggestions(false);
    showToast(`Added "${name}"`, 'success');
  };

  const handleInlineAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHouseholdId || !listId || !canEdit) return;
    const trimmed = itemQuery.trim();
    if (!trimmed) return;

    setAddingItem(true);
    try {
      // Reuse existing catalog item if exact match
      if (exactCatalogMatch) {
        await handleAddCatalogItem(
          exactCatalogMatch.itemId,
          exactCatalogMatch.name,
          exactCatalogMatch.categoryId,
          exactCatalogMatch.categoryName,
          exactCatalogMatch.defaultNotes
        );
        return;
      }

      // If offline, generate a temporary client itemId and queue ADD_LIST_ITEM directly
      if (!navigator.onLine) {
        const tempId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `tmp-${Date.now()}`;
        const pickedCat = (categoriesQuery.data ?? []).find(
          (c) => c.categoryId === selectedCategoryId
        );
        const catName =
          selectedCategoryId === '__new__'
            ? newCategoryName.trim() || null
            : pickedCat?.name ?? null;
        await handleAddCatalogItem(
          tempId,
          trimmed,
          selectedCategoryId && selectedCategoryId !== '__new__' ? selectedCategoryId : null,
          catName,
          notes.trim() || null
        );
        return;
      }

      // Resolve or create category when online
      let categoryId: string | null = null;
      let categoryName: string | null = null;

      if (selectedCategoryId === '__new__' && newCategoryName.trim()) {
        const createdCat = await catalogApi.createCategory(
          activeHouseholdId,
          newCategoryName.trim()
        );
        categoryId = createdCat.categoryId;
        categoryName = createdCat.name;
        void queryClient.invalidateQueries({ queryKey: queryKeys.categories(activeHouseholdId) });
      } else if (selectedCategoryId) {
        const found = (categoriesQuery.data ?? []).find((c) => c.categoryId === selectedCategoryId);
        categoryId = found?.categoryId ?? null;
        categoryName = found?.name ?? null;
      }

      // Create catalog item first so it lives in household catalog
      const createdItem = await catalogApi.create(activeHouseholdId, {
        name: trimmed,
        categoryId,
        categoryName,
        defaultNotes: notes.trim() || null,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog(activeHouseholdId, false) });

      await handleAddCatalogItem(
        createdItem.itemId,
        createdItem.name,
        createdItem.categoryId,
        createdItem.categoryName,
        createdItem.defaultNotes
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add item', 'error');
    } finally {
      setAddingItem(false);
    }
  };

  if (listQuery.isLoading) {
    return <PageSpinner label="Loading shopping list..." />;
  }

  if (!list) {
    return (
      <EmptyState
        icon={<StoreIcon className="h-6 w-6" />}
        title="Shopping list not found"
        description="This list may have been deleted or isn't cached offline yet."
        action={
          <Link
            to="/lists"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to lists
          </Link>
        }
      />
    );
  }

  const totalCount = allItems.length;
  const purchasedCount = purchasedItems.length;
  const progressPct = totalCount > 0 ? Math.round((purchasedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Link
              to="/lists"
              className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All lists
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {list.name}
              </h1>
              {isArchived && (
                <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  Archived
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {purchasedCount} of {totalCount} purchased ({progressPct}%)
            </p>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setCompleteOpen(true)}
              data-testid="complete-list-btn"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 sm:text-sm"
            >
              <Archive className="h-4 w-4" />
              <span>Complete</span>
            </button>
          )}
          {canManage && isArchived && (
            <button
              type="button"
              onClick={() => {
                setCloneName(`${list.name} (Copy)`);
                setCloneOpen(true);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 sm:text-sm"
            >
              <Copy className="h-4 w-4" />
              <span>Clone list</span>
            </button>
          )}
        </div>

        {/* Progress bar */}
        <div className="h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Controls row: group/sort mode + target store */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="inline-flex rounded-xl bg-slate-200/70 p-1"
            role="group"
            aria-label="Sort and group mode"
          >
            {(
              [
                { value: 'STORE', label: 'Store Layout' },
                { value: 'CATEGORY', label: 'Category' },
                { value: 'NAME', label: 'Name' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setGroupMode(opt.value)}
                data-testid={`group-mode-${opt.value.toLowerCase()}`}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  groupMode === opt.value
                    ? 'bg-white text-emerald-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <StoreIcon className="h-4 w-4 shrink-0 text-slate-400" />
            {canEdit ? (
              <select
                aria-label="Target store"
                data-testid="list-store-selector"
                value={list.targetStoreId ?? ''}
                onChange={(e) => updateStoreMutation.mutate(e.target.value || null)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-auto sm:text-sm"
              >
                <option value="">No target store</option>
                {attachedStores.length > 0 && (
                  <optgroup label="Attached stores">
                    {attachedStores.map((s) => (
                      <option key={s.storeId} value={s.storeId}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherStores.length > 0 && (
                  <optgroup label="Other stores">
                    {otherStores.map((s) => (
                      <option key={s.storeId} value={s.storeId}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            ) : (
              <span className="text-xs font-medium text-slate-600 sm:text-sm">
                {selectedStore?.name ?? 'No target store'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Inline add item bar (hidden for SHOPPER and archived lists) */}
      {canEdit && (
        <form
          onSubmit={handleInlineAddSubmit}
          className="relative rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={itemQuery}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setItemQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Add item (or type a new one)..."
                data-testid="add-list-item-input"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  {suggestions.map((item) => (
                    <button
                      key={item.itemId}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        void handleAddCatalogItem(
                          item.itemId,
                          item.name,
                          item.categoryId,
                          item.categoryName,
                          item.defaultNotes
                        )
                      }
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-emerald-50"
                    >
                      <span className="font-medium text-slate-900">{item.name}</span>
                      <span className="text-xs text-slate-500">
                        {item.categoryName ?? 'Other'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={addingItem || !itemQuery.trim()}
              data-testid="add-list-item-btn"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Add</span>
            </button>
          </div>

          {itemQuery.trim() && (
            <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="Qty (e.g. 2 bags)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
              />
              {!exactCatalogMatch && (
                <select
                  aria-label="Category for new catalog item"
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500"
                >
                  <option value="">Category (optional)</option>
                  {(categoriesQuery.data ?? []).map((cat) => (
                    <option key={cat.categoryId} value={cat.categoryId}>
                      {cat.name}
                    </option>
                  ))}
                  <option value="__new__">+ Create new category...</option>
                </select>
              )}
            </div>
          )}

          {!exactCatalogMatch && itemQuery.trim() && selectedCategoryId === '__new__' && (
            <div className="mt-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="New category name (e.g. Bakery)"
                className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 py-2 text-xs outline-none focus:border-emerald-500"
              />
            </div>
          )}
        </form>
      )}

      {/* Unpurchased items section */}
      {unpurchasedItems.length === 0 && purchasedItems.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="This list is empty"
          description={
            canEdit
              ? 'Use the search bar above to add items from your catalog or create new ones.'
              : 'No items have been added to this list yet.'
          }
        />
      ) : unpurchasedItems.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-6 text-center">
          <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
          <p className="mt-2 text-sm font-semibold text-emerald-900">
            All items checked off!
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCompleteOpen(true)}
              className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Complete &amp; Archive list
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4" data-testid="unpurchased-section">
          {groupedUnpurchased.map((group) => {
            const isExcluded = group.kind === 'excluded';
            const isUnmapped = group.kind === 'unmapped';
            return (
              <section
                key={group.key}
                data-testid={`group-${group.kind}`}
                className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${
                  isExcluded
                    ? 'border-amber-200'
                    : isUnmapped
                      ? 'border-slate-200'
                      : 'border-slate-200'
                }`}
              >
                {group.kind !== 'flat' && (
                  <header
                    className={`flex items-center justify-between border-b px-4 py-2.5 ${
                      isExcluded
                        ? 'border-amber-100 bg-amber-50/80 text-amber-950'
                        : isUnmapped
                          ? 'border-slate-100 bg-slate-100/70 text-slate-700'
                          : 'border-slate-100 bg-emerald-50/60 text-emerald-950'
                    }`}
                  >
                    <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                      {isExcluded && <MapPinOff className="h-3.5 w-3.5 text-amber-600" />}
                      <span>{group.label}</span>
                    </h2>
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {group.items.length}
                    </span>
                  </header>
                )}

                <ul className="divide-y divide-slate-100">
                  {group.items.map((item) => (
                    <li
                      key={item.itemId}
                      data-testid={`list-item-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
                      className="flex min-h-[58px] items-center gap-2 pr-2 transition hover:bg-slate-50/70"
                    >
                      <button
                        type="button"
                        disabled={isArchived}
                        onClick={() => void handleTogglePurchased(item)}
                        className="flex min-h-[58px] flex-1 items-center gap-3.5 px-4 py-2.5 text-left active:bg-emerald-50 disabled:cursor-default"
                        aria-label={`Mark ${item.name} as purchased`}
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 bg-white transition hover:border-emerald-500" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-[15px] font-medium text-slate-900">
                              {item.name}
                            </span>
                            {item.quantity && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                                {item.quantity}
                              </span>
                            )}
                          </div>
                          {(item.notes || (groupMode === 'STORE' && item.categoryName && isUnmapped)) && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {item.notes ?? item.categoryName}
                            </p>
                          )}
                        </div>
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveItem(item)}
                          className="rounded-xl p-2.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${item.name} from list`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {/* Separate Purchased section on the same screen */}
      {purchasedItems.length > 0 && (
        <section
          data-testid="purchased-section"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70"
        >
          <button
            type="button"
            onClick={() => setPurchasedExpanded((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
              <Check className="h-4 w-4 text-emerald-600" />
              Purchased ({purchasedItems.length})
            </span>
            {purchasedExpanded ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {purchasedExpanded && (
            <ul className="divide-y divide-slate-200/70 border-t border-slate-200/70">
              {purchasedItems.map((item) => (
                <li
                  key={item.itemId}
                  data-testid={`purchased-item-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
                  className="flex min-h-[52px] items-center gap-2 pr-2"
                >
                  <button
                    type="button"
                    disabled={isArchived}
                    onClick={() => void handleTogglePurchased(item)}
                    className="flex min-h-[52px] flex-1 items-center gap-3.5 px-4 py-2 text-left disabled:cursor-default"
                    aria-label={`Return ${item.name} to unpurchased`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-4 w-4 stroke-[3]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-[15px] text-slate-500 line-through">{item.name}</span>
                      {item.quantity && (
                        <span className="ml-2 text-xs text-slate-400">{item.quantity}</span>
                      )}
                    </div>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveItem(item)}
                      className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove ${item.name} from list`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Complete & Archive Modal */}
      <Modal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Complete & Archive list"
        subtitle={`Archive "${list.name}" and optionally sync with your household pantry.`}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700">
            <strong>{purchasedCount}</strong> of <strong>{totalCount}</strong> items are marked purchased.
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={clearReplenishment}
              onChange={(e) => setClearReplenishment(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Clear pantry &ldquo;Need to buy&rdquo; flags
              </div>
              <div className="text-xs text-slate-500">
                Marks purchased staples as restocked in your pantry.
              </div>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={addPurchasedAsStaples}
              onChange={(e) => setAddPurchasedAsStaples(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Add purchased items as pantry staples
              </div>
              <div className="text-xs text-slate-500">
                Tracks newly bought items in your recurring pantry list.
              </div>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCompleteOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={completeMutation.isPending}
              onClick={() => completeMutation.mutate()}
              data-testid="confirm-complete-list-btn"
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {completeMutation.isPending ? 'Archiving...' : 'Archive list'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Clone Modal */}
      <Modal
        open={cloneOpen}
        onClose={() => setCloneOpen(false)}
        title="Clone archived list"
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cloneMutation.mutate(cloneName.trim() || undefined);
          }}
          className="space-y-4"
        >
          <input
            type="text"
            autoFocus
            value={cloneName}
            onChange={(e) => setCloneName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCloneOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={cloneMutation.isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {cloneMutation.isPending ? 'Cloning...' : 'Clone'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

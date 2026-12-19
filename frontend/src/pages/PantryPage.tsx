import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Flag,
  Package,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { pantryApi } from '../api/endpoints';
import type { PantryItem } from '../api/types';
import { useHousehold } from '../hooks/useHousehold';
import {
  queryKeys,
  useCatalogQuery,
  useCategoriesQuery,
  usePantryQuery,
  useShoppingListsQuery,
} from '../hooks/useQueries';
import { EmptyState } from '../components/EmptyState';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

export function PantryPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { activeHousehold, activeHouseholdId, canManage } = useHousehold();

  const pantryQuery = usePantryQuery(activeHouseholdId);
  const catalogQuery = useCatalogQuery(activeHouseholdId, false);
  const categoriesQuery = useCategoriesQuery(activeHouseholdId);
  const activeListsQuery = useShoppingListsQuery(activeHouseholdId, 'ACTIVE');

  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [targetListId, setTargetListId] = useState('');

  // Inline add staple form
  const [newName, setNewName] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [notes, setNotes] = useState('');

  const items = pantryQuery.data ?? [];
  const activeLists = activeListsQuery.data ?? [];
  const effectiveTargetListId =
    targetListId && activeLists.some((l) => l.listId === targetListId)
      ? targetListId
      : activeLists[0]?.listId ?? '';

  const flaggedItems = useMemo(() => items.filter((i) => i.requiredForPurchase), [items]);
  const visibleItems = useMemo(
    () =>
      (onlyFlagged ? flaggedItems : items).slice().sort((a, b) => a.name.localeCompare(b.name)),
    [items, flaggedItems, onlyFlagged]
  );

  const pantryIds = useMemo(() => new Set(items.map((i) => i.itemId)), [items]);
  const catalogSuggestions = useMemo(() => {
    const q = newName.trim().toLowerCase();
    const pool = (catalogQuery.data ?? []).filter((c) => !c.isDeleted && !pantryIds.has(c.itemId));
    if (!q) return [];
    return pool.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6);
  }, [catalogQuery.data, newName, pantryIds]);

  const toggleFlagMutation = useMutation({
    mutationFn: (item: PantryItem) =>
      pantryApi.update(activeHouseholdId!, item.itemId, {
        requiredForPurchase: !item.requiredForPurchase,
        notes: item.notes,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pantry(activeHouseholdId!) });
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to update staple', 'error');
    },
  });

  const addMutation = useMutation({
    mutationFn: (payload: {
      itemId?: string;
      name?: string;
      categoryId?: string | null;
      categoryName?: string | null;
      notes?: string | null;
      requiredForPurchase?: boolean;
    }) => pantryApi.add(activeHouseholdId!, payload),
    onSuccess: (added) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pantry(activeHouseholdId!) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog(activeHouseholdId!, false) });
      setNewName('');
      setSelectedCatalogId('');
      setCategoryId('');
      setNotes('');
      showToast(`Added "${added.name}" to pantry`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to add staple', 'error');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (itemId: string) => pantryApi.remove(activeHouseholdId!, itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pantry(activeHouseholdId!) });
      showToast('Removed from pantry', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to remove staple', 'error');
    },
  });

  const pushMutation = useMutation({
    mutationFn: (itemIds?: string[]) =>
      pantryApi.push(activeHouseholdId!, {
        targetListId: effectiveTargetListId,
        itemIds,
      }),
    onSuccess: (_res, itemIds) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingList(activeHouseholdId!, effectiveTargetListId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
      const count = itemIds ? itemIds.length : flaggedItems.length;
      const listName = activeLists.find((l) => l.listId === effectiveTargetListId)?.name ?? 'list';
      showToast(`Pushed ${count} item(s) to "${listName}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to push pantry items', 'error');
    },
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed && !selectedCatalogId) return;

    if (selectedCatalogId) {
      addMutation.mutate({
        itemId: selectedCatalogId,
        notes: notes.trim() || null,
        requiredForPurchase: true,
      });
      return;
    }

    const cat = (categoriesQuery.data ?? []).find((c) => c.categoryId === categoryId);
    addMutation.mutate({
      name: trimmed,
      categoryId: cat?.categoryId ?? null,
      categoryName: cat?.name ?? null,
      notes: notes.trim() || null,
      requiredForPurchase: true,
    });
  };

  if (!activeHouseholdId) {
    return (
      <EmptyState
        icon={<Package className="h-6 w-6" />}
        title="No household selected"
        description="Select or create a household to manage pantry staples."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pantry Staples</h1>
          <p className="text-sm text-slate-500">
            {activeHousehold?.name} · {flaggedItems.length} flagged to buy
          </p>
        </div>

        {canManage && flaggedItems.length > 0 && activeLists.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target shopping list"
              data-testid="pantry-target-list-select"
              value={effectiveTargetListId}
              onChange={(e) => setTargetListId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-500 sm:text-sm"
            >
              {activeLists.map((list) => (
                <option key={list.listId} value={list.listId}>
                  {list.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pushMutation.isPending}
              onClick={() => pushMutation.mutate(undefined)}
              data-testid="pantry-bulk-push-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
            >
              <Send className="h-4 w-4" />
              Push all flagged ({flaggedItems.length})
            </button>
          </div>
        )}
      </div>

      {/* Filter pills */}
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setOnlyFlagged(false)}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
            !onlyFlagged ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'
          }`}
        >
          All staples ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setOnlyFlagged(true)}
          data-testid="pantry-filter-need-to-buy"
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
            onlyFlagged ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Flag className="h-3.5 w-3.5" />
          Need to buy ({flaggedItems.length})
        </button>
      </div>

      {/* Inline add staple form */}
      {canManage && (
        <form
          onSubmit={handleAddSubmit}
          className="relative rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setSelectedCatalogId('');
                }}
                placeholder="Add pantry staple (e.g. Olive Oil)..."
                data-testid="add-pantry-input"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />
              {catalogSuggestions.length > 0 && !selectedCatalogId && (
                <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  {catalogSuggestions.map((catItem) => (
                    <button
                      key={catItem.itemId}
                      type="button"
                      onClick={() => {
                        setSelectedCatalogId(catItem.itemId);
                        setNewName(catItem.name);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-emerald-50"
                    >
                      <span className="font-medium text-slate-900">{catItem.name}</span>
                      <span className="text-xs text-slate-500">
                        {catItem.categoryName ?? 'Other'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!selectedCatalogId && (
              <select
                aria-label="Category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                <option value="">Category</option>
                {(categoriesQuery.data ?? []).map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes"
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 sm:w-40"
            />
            <button
              type="submit"
              disabled={addMutation.isPending || !newName.trim()}
              data-testid="add-pantry-btn"
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </form>
      )}

      {pantryQuery.isLoading ? (
        <PageSpinner label="Loading pantry..." />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title={onlyFlagged ? 'Nothing flagged to buy' : 'Your pantry is empty'}
          description={
            onlyFlagged
              ? 'All tracked staples are stocked! Toggle off the filter to see everything.'
              : 'Track household staples like milk, coffee, and olive oil so you can push low items straight onto a shopping list.'
          }
        />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {visibleItems.map((item) => (
            <li
              key={item.itemId}
              data-testid={`pantry-item-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
              className="flex min-h-[60px] items-center gap-3 px-4 py-3"
            >
              <button
                type="button"
                disabled={!canManage || toggleFlagMutation.isPending}
                onClick={() => toggleFlagMutation.mutate(item)}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition disabled:cursor-default ${
                  item.requiredForPurchase
                    ? 'border-amber-300 bg-amber-100 text-amber-700'
                    : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-300 hover:text-amber-600'
                }`}
                aria-label={
                  item.requiredForPurchase
                    ? `Clear need-to-buy flag for ${item.name}`
                    : `Flag ${item.name} as need to buy`
                }
                title={item.requiredForPurchase ? 'Need to buy' : 'In stock'}
              >
                <Flag className="h-4 w-4" />
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                  {item.categoryName && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {item.categoryName}
                    </span>
                  )}
                  {item.requiredForPurchase && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Need to buy
                    </span>
                  )}
                </div>
                {item.notes && <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>}
              </div>

              {canManage && (
                <div className="flex shrink-0 items-center gap-1">
                  {activeLists.length > 0 && (
                    <button
                      type="button"
                      disabled={pushMutation.isPending}
                      onClick={() => pushMutation.mutate([item.itemId])}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      title="Push to active shopping list"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Push</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(item.itemId)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Remove ${item.name} from pantry`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

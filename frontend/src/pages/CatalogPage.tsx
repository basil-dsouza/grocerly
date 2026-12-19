import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Edit3, Plus, Search, Tag, Trash2, X } from 'lucide-react';
import { catalogApi } from '../api/endpoints';
import type { CatalogItem } from '../api/types';
import { useHousehold } from '../hooks/useHousehold';
import { queryKeys, useCatalogQuery, useCategoriesQuery } from '../hooks/useQueries';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

export function CatalogPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { activeHousehold, activeHouseholdId, canManage } = useHousehold();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);

  // Item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemNotes, setItemNotes] = useState('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);

  // Categories modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const catalogQuery = useCatalogQuery(activeHouseholdId, includeDeleted);
  const categoriesQuery = useCategoriesQuery(activeHouseholdId);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalogQuery.data ?? [])
      .filter((item) => {
        if (categoryFilter === '__uncat__' && item.categoryName) return false;
        if (categoryFilter && categoryFilter !== '__uncat__' && item.categoryId !== categoryFilter) {
          return false;
        }
        if (q && !item.name.toLowerCase().includes(q) && !(item.categoryName ?? '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [catalogQuery.data, search, categoryFilter]);

  const invalidateCatalog = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.catalog(activeHouseholdId!, false) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.catalog(activeHouseholdId!, true) });
  };

  const saveItemMutation = useMutation({
    mutationFn: () => {
      const cat = (categoriesQuery.data ?? []).find((c) => c.categoryId === itemCategoryId);
      const payload = {
        name: itemName.trim(),
        categoryId: cat?.categoryId ?? null,
        categoryName: cat?.name ?? null,
        defaultNotes: itemNotes.trim() || null,
      };
      if (editingItem) {
        return catalogApi.update(activeHouseholdId!, editingItem.itemId, payload);
      }
      return catalogApi.create(activeHouseholdId!, payload);
    },
    onSuccess: (saved) => {
      invalidateCatalog();
      setItemModalOpen(false);
      showToast(editingItem ? `Updated "${saved.name}"` : `Added "${saved.name}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to save item', 'error');
    },
  });

  const softDeleteMutation = useMutation({
    mutationFn: (itemId: string) => catalogApi.softDelete(activeHouseholdId!, itemId),
    onSuccess: () => {
      invalidateCatalog();
      setDeleteTarget(null);
      showToast('Item soft-deleted from catalog (archived lists remain intact)', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to delete item', 'error');
    },
  });

  const addCategoryMutation = useMutation({
    mutationFn: (name: string) => catalogApi.createCategory(activeHouseholdId!, name),
    onSuccess: (cat) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.categories(activeHouseholdId!) });
      setNewCatName('');
      showToast(`Created category "${cat.name}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to create category', 'error');
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (categoryId: string) => catalogApi.deleteCategory(activeHouseholdId!, categoryId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.categories(activeHouseholdId!) });
      showToast('Category deleted', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to delete category', 'error');
    },
  });

  const openCreateItem = () => {
    setEditingItem(null);
    setItemName('');
    setItemCategoryId('');
    setItemNotes('');
    setItemModalOpen(true);
  };

  const openEditItem = (item: CatalogItem) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemCategoryId(item.categoryId ?? '');
    setItemNotes(item.defaultNotes ?? '');
    setItemModalOpen(true);
  };

  if (!activeHouseholdId) {
    return (
      <EmptyState
        icon={<BookOpen className="h-6 w-6" />}
        title="No household selected"
        description="Select or create a household to browse its catalog."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Catalog</h1>
          <p className="text-sm text-slate-500">
            {activeHousehold?.name} · Soft-delete items safely here
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              data-testid="manage-categories-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Tag className="h-4 w-4" />
              Categories
            </button>
            <button
              type="button"
              onClick={openCreateItem}
              data-testid="add-catalog-item-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Add item
            </button>
          </div>
        )}
      </div>

      {/* Search & filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search catalog items..."
            data-testid="catalog-search-input"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">All categories</option>
          {(categoriesQuery.data ?? []).map((cat) => (
            <option key={cat.categoryId} value={cat.categoryId}>
              {cat.name}
            </option>
          ))}
          <option value="__uncat__">Uncategorized</option>
        </select>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => setIncludeDeleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          Show deleted
        </label>
      </div>

      {catalogQuery.isLoading ? (
        <PageSpinner label="Loading catalog..." />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="No catalog items found"
          description="Try clearing your search filter or add a new item to your household catalog."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <ul className="divide-y divide-slate-100">
            {filteredItems.map((item) => (
              <li
                key={item.itemId}
                data-testid={`catalog-item-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
                className={`flex items-center justify-between gap-3 px-4 py-3 ${
                  item.isDeleted ? 'bg-slate-50 opacity-65' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        item.isDeleted ? 'text-slate-500 line-through' : 'text-slate-900'
                      }`}
                    >
                      {item.name}
                    </span>
                    {item.categoryName && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        {item.categoryName}
                      </span>
                    )}
                    {item.isDeleted && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        Deleted
                      </span>
                    )}
                  </div>
                  {item.defaultNotes && (
                    <p className="mt-0.5 text-xs text-slate-500">{item.defaultNotes}</p>
                  )}
                </div>

                {canManage && !item.isDeleted && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditItem(item)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Edit ${item.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      data-testid={`soft-delete-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Delete ${item.name}`}
                      title="Soft-delete from catalog"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Add/Edit item modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Edit catalog item' : 'Add catalog item'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!itemName.trim()) return;
            saveItemMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Item name</label>
            <input
              type="text"
              required
              autoFocus
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Greek Yogurt"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
            <select
              value={itemCategoryId}
              onChange={(e) => setItemCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Uncategorized</option>
              {(categoriesQuery.data ?? []).map((cat) => (
                <option key={cat.categoryId} value={cat.categoryId}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default notes</label>
            <input
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder="e.g. Unsweetened, 500g tub"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveItemMutation.isPending || !itemName.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saveItemMutation.isPending ? 'Saving...' : editingItem ? 'Save changes' : 'Add item'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Categories modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Manage categories"
        subtitle="Categories map to store aisles in your Store Layout view."
        size="sm"
      >
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCatName.trim()) return;
              addCategoryMutation.mutate(newCatName.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={addCategoryMutation.isPending || !newCatName.trim()}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Add
            </button>
          </form>

          <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {(categoriesQuery.data ?? []).length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500">No categories yet.</li>
            ) : (
              (categoriesQuery.data ?? []).map((cat) => (
                <li key={cat.categoryId} className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm text-slate-800">{cat.name}</span>
                  <button
                    type="button"
                    onClick={() => deleteCategoryMutation.mutate(cat.categoryId)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Delete category ${cat.name}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && softDeleteMutation.mutate(deleteTarget.itemId)}
        title="Soft-delete catalog item?"
        message={`"${deleteTarget?.name ?? ''}" will be hidden from the active catalog, but kept on archived shopping lists for history integrity.`}
        confirmLabel="Soft-delete"
        isPending={softDeleteMutation.isPending}
      />
    </div>
  );
}

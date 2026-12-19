import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Edit3,
  Globe,
  Link2,
  Link2Off,
  Lock,
  Plus,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import { storesApi } from '../api/endpoints';
import type { AisleEntry, Store } from '../api/types';
import { useAuth } from '../hooks/useAuth';
import { useHousehold } from '../hooks/useHousehold';
import { queryKeys, useCategoriesQuery, useStoresQuery } from '../hooks/useQueries';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

interface DirectoryRow {
  categoryName: string;
  aisleLabel: string;
  sortOrder: number;
  isExcluded: boolean;
}

export function StoresPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { activeHousehold, activeHouseholdId, canManage, refetchHouseholds } = useHousehold();

  const storesQuery = useStoresQuery(Boolean(user));
  const categoriesQuery = useCategoriesQuery(activeHouseholdId);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [storeName, setStoreName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [customCategory, setCustomCategory] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Store | null>(null);

  const attachedIds = useMemo(
    () => new Set(activeHousehold?.attachedStoreIds ?? []),
    [activeHousehold?.attachedStoreIds]
  );

  const { attachedStores, publicStores, privateStores } = useMemo(() => {
    const all = storesQuery.data ?? [];
    return {
      attachedStores: all.filter((s) => attachedIds.has(s.storeId)),
      publicStores: all.filter((s) => s.isPublic && !attachedIds.has(s.storeId)),
      privateStores: all.filter(
        (s) => !s.isPublic && !attachedIds.has(s.storeId)
      ),
    };
  }, [storesQuery.data, attachedIds]);

  const attachMutation = useMutation({
    mutationFn: (storeId: string) => storesApi.attach(activeHouseholdId!, storeId),
    onSuccess: async () => {
      await refetchHouseholds();
      void queryClient.invalidateQueries({ queryKey: queryKeys.stores });
      showToast('Store attached to household', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to attach store', 'error');
    },
  });

  const detachMutation = useMutation({
    mutationFn: (storeId: string) => storesApi.detach(activeHouseholdId!, storeId),
    onSuccess: async () => {
      await refetchHouseholds();
      void queryClient.invalidateQueries({ queryKey: queryKeys.stores });
      showToast('Store detached from household', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to detach store', 'error');
    },
  });

  const saveStoreMutation = useMutation({
    mutationFn: async () => {
      const aisleDirectory: Record<string, AisleEntry> = {};
      for (const row of rows) {
        const key = row.categoryName.trim();
        if (!key) continue;
        // Omit blank non-excluded rows so incomplete categories stay unmapped ("Unmapped / Other")
        if (!row.isExcluded && !row.aisleLabel.trim()) continue;
        aisleDirectory[key] = {
          aisleLabel: row.aisleLabel.trim(),
          sortOrder: Number.isFinite(row.sortOrder) ? row.sortOrder : 0,
          isExcluded: Boolean(row.isExcluded),
        };
      }
      if (editingStore) {
        return storesApi.update(editingStore.storeId, {
          name: storeName.trim(),
          isPublic,
          aisleDirectory,
        });
      }
      return storesApi.create({
        name: storeName.trim(),
        householdId: isPublic ? null : activeHouseholdId,
        isPublic,
        aisleDirectory,
      });
    },
    onSuccess: async (saved) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.stores });
      await refetchHouseholds();
      setModalOpen(false);
      showToast(editingStore ? `Updated "${saved.name}"` : `Created "${saved.name}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to save store', 'error');
    },
  });

  const deleteStoreMutation = useMutation({
    mutationFn: (storeId: string) => storesApi.remove(storeId),
    onSuccess: async () => {
      setDeleteTarget(null);
      await refetchHouseholds();
      void queryClient.invalidateQueries({ queryKey: queryKeys.stores });
      showToast('Store deleted', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to delete store', 'error');
    },
  });

  const openCreateModal = () => {
    setEditingStore(null);
    setStoreName('');
    setIsPublic(false);
    const cats = (categoriesQuery.data ?? []).map((c, idx) => ({
      categoryName: c.name,
      aisleLabel: '',
      sortOrder: (idx + 1) * 10,
      isExcluded: false,
    }));
    setRows(cats);
    setCustomCategory('');
    setModalOpen(true);
  };

  const openEditModal = (store: Store) => {
    setEditingStore(store);
    setStoreName(store.name);
    setIsPublic(store.isPublic);

    const seen = new Set<string>();
    const merged: DirectoryRow[] = [];

    for (const [categoryName, entry] of Object.entries(store.aisleDirectory ?? {})) {
      seen.add(categoryName.toLowerCase());
      merged.push({
        categoryName,
        aisleLabel: entry.aisleLabel ?? '',
        sortOrder: entry.sortOrder ?? 0,
        isExcluded: Boolean(entry.isExcluded),
      });
    }

    for (const cat of categoriesQuery.data ?? []) {
      if (!seen.has(cat.name.toLowerCase())) {
        merged.push({
          categoryName: cat.name,
          aisleLabel: '',
          sortOrder: (merged.length + 1) * 10,
          isExcluded: false,
        });
      }
    }

    merged.sort((a, b) => a.sortOrder - b.sortOrder);
    setRows(merged);
    setCustomCategory('');
    setModalOpen(true);
  };

  const canModifyStore = (store: Store) =>
    Boolean(user?.superAdmin || store.ownerUserId === user?.userId);

  const renderStoreCard = (store: Store, isAttached: boolean) => {
    const dirEntries = Object.entries(store.aisleDirectory ?? {});
    const mappedCount = dirEntries.filter(([, e]) => !e.isExcluded).length;
    const excludedCount = dirEntries.filter(([, e]) => e.isExcluded).length;

    return (
      <div
        key={store.storeId}
        data-testid={`store-card-${store.name.toLowerCase().replace(/\s+/g, '-')}`}
        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{store.name}</h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                    store.isPublic
                      ? 'bg-sky-50 text-sky-800'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {store.isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {store.isPublic ? 'Public' : 'Private'}
                </span>
                <span className="text-slate-500">
                  {mappedCount} mapped aisle{mappedCount === 1 ? '' : 's'}
                  {excludedCount > 0 ? ` · ${excludedCount} excluded` : ''}
                </span>
              </div>
            </div>
            {canModifyStore(store) && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditModal(store)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={`Edit ${store.name}`}
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(store)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`Delete ${store.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {dirEntries.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {dirEntries
                .sort(([, a], [, b]) => a.sortOrder - b.sortOrder)
                .slice(0, 6)
                .map(([cat, entry]) => (
                  <span
                    key={cat}
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                      entry.isExcluded
                        ? 'bg-amber-50 text-amber-800 line-through'
                        : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {cat}: {entry.isExcluded ? 'Not stocked' : entry.aisleLabel}
                  </span>
                ))}
              {dirEntries.length > 6 && (
                <span className="px-1 py-0.5 text-[11px] text-slate-400">
                  +{dirEntries.length - 6} more
                </span>
              )}
            </div>
          )}
        </div>

        {canManage && activeHouseholdId && (
          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            {isAttached ? (
              <button
                type="button"
                disabled={detachMutation.isPending}
                onClick={() => detachMutation.mutate(store.storeId)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <Link2Off className="h-3.5 w-3.5" />
                Detach
              </button>
            ) : (
              <button
                type="button"
                disabled={attachMutation.isPending}
                onClick={() => attachMutation.mutate(store.storeId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Link2 className="h-3.5 w-3.5" />
                Attach to household
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Stores</h1>
          <p className="text-sm text-slate-500">
            Configure aisle layouts for faster one-handed shopping
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            data-testid="create-store-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            New store
          </button>
        )}
      </div>

      {storesQuery.isLoading ? (
        <PageSpinner label="Loading stores..." />
      ) : (storesQuery.data ?? []).length === 0 ? (
        <EmptyState
          icon={<StoreIcon className="h-6 w-6" />}
          title="No stores yet"
          description="Create a store and map its aisles so your shopping lists automatically sort in walking order."
          action={
            canManage ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Create first store
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {attachedStores.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Attached to {activeHousehold?.name}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {attachedStores.map((s) => renderStoreCard(s, true))}
              </div>
            </section>
          )}

          {publicStores.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Public stores
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {publicStores.map((s) => renderStoreCard(s, false))}
              </div>
            </section>
          )}

          {privateStores.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                My private stores
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {privateStores.map((s) => renderStoreCard(s, false))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Create / Edit Store Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingStore ? `Edit ${editingStore.name}` : 'Create store'}
        subtitle="Leave a category blank to keep it in 'Unmapped / Other'. Check 'Exclude' only if truly not stocked."
        size="lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!storeName.trim()) return;
            saveStoreMutation.mutate();
          }}
          className="space-y-5"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Store name</label>
              <input
                type="text"
                required
                autoFocus
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Fresh Market Downtown"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-3 self-end rounded-xl border border-slate-200 px-3.5 py-2.5">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">Public store template</div>
                <div className="text-[11px] text-slate-500">Visible to other households</div>
              </div>
            </label>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Aisle Directory
              </h3>
            </div>

            <div className="space-y-2">
              {rows.map((row, idx) => (
                <div
                  key={`${row.categoryName}-${idx}`}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                >
                  <div className="col-span-12 text-xs font-semibold text-slate-800 sm:col-span-3">
                    {row.categoryName}
                  </div>
                  <div className="col-span-7 sm:col-span-4">
                    <input
                      type="text"
                      disabled={row.isExcluded}
                      value={row.aisleLabel}
                      onChange={(e) => {
                        const value = e.target.value;
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, aisleLabel: value } : r))
                        );
                      }}
                      placeholder={row.isExcluded ? 'Not stocked' : 'e.g. Aisle 2'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <input
                      type="number"
                      aria-label={`Sort order for ${row.categoryName}`}
                      value={row.sortOrder}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, sortOrder: value } : r))
                        );
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="col-span-12 flex items-center justify-between sm:col-span-3 sm:justify-end sm:gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-800">
                      <input
                        type="checkbox"
                        checked={row.isExcluded}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, isExcluded: checked } : r))
                          );
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                      />
                      Exclude
                    </label>
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove row ${row.categoryName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Add category to directory..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = customCategory.trim();
                  if (!trimmed) return;
                  if (rows.some((r) => r.categoryName.toLowerCase() === trimmed.toLowerCase())) {
                    return;
                  }
                  setRows((prev) => [
                    ...prev,
                    {
                      categoryName: trimmed,
                      aisleLabel: '',
                      sortOrder: (prev.length + 1) * 10,
                      isExcluded: false,
                    },
                  ]);
                  setCustomCategory('');
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                + Add row
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveStoreMutation.isPending || !storeName.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saveStoreMutation.isPending ? 'Saving...' : editingStore ? 'Save store' : 'Create store'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteStoreMutation.mutate(deleteTarget.storeId)}
        title="Delete store?"
        message={`This permanently removes "${deleteTarget?.name ?? ''}".`}
        confirmLabel="Delete store"
        isPending={deleteStoreMutation.isPending}
      />
    </div>
  );
}

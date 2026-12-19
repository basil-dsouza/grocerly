import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ChevronRight,
  Copy,
  Plus,
  ShoppingBasket,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import { shoppingListsApi } from '../api/endpoints';
import type { ShoppingList, ShoppingListStatus } from '../api/types';
import { useHousehold } from '../hooks/useHousehold';
import {
  queryKeys,
  useShoppingListsQuery,
  useStoresQuery,
} from '../hooks/useQueries';
import { deleteCachedShoppingList } from '../offline/db';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ShoppingListsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { activeHousehold, activeHouseholdId, canManage } = useHousehold();

  const [tab, setTab] = useState<ShoppingListStatus>('ACTIVE');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStoreId, setNewStoreId] = useState('');
  const [cloneTarget, setCloneTarget] = useState<ShoppingList | null>(null);
  const [cloneName, setCloneName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ShoppingList | null>(null);

  const listsQuery = useShoppingListsQuery(activeHouseholdId, tab);
  const storesQuery = useStoresQuery(Boolean(activeHouseholdId));

  const storeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of storesQuery.data ?? []) {
      map.set(s.storeId, s.name);
    }
    return map;
  }, [storesQuery.data]);

  const attachedStores = useMemo(() => {
    const attachedIds = new Set(activeHousehold?.attachedStoreIds ?? []);
    return (storesQuery.data ?? []).filter((s) => attachedIds.has(s.storeId));
  }, [storesQuery.data, activeHousehold]);

  const otherStores = useMemo(() => {
    const attachedIds = new Set(activeHousehold?.attachedStoreIds ?? []);
    return (storesQuery.data ?? []).filter((s) => !attachedIds.has(s.storeId));
  }, [storesQuery.data, activeHousehold]);

  const createMutation = useMutation({
    mutationFn: (payload: { name?: string; targetStoreId?: string | null }) =>
      shoppingListsApi.create(activeHouseholdId!, payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
      setCreateOpen(false);
      showToast(`Created "${created.name}"`, 'success');
      navigate(`/lists/${created.listId}`);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to create list', 'error');
    },
  });

  const cloneMutation = useMutation({
    mutationFn: ({ listId, name }: { listId: string; name?: string }) =>
      shoppingListsApi.clone(activeHouseholdId!, listId, name),
    onSuccess: (cloned) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, 'ACTIVE'),
      });
      setCloneTarget(null);
      setCloneName('');
      showToast(`Cloned to "${cloned.name}"`, 'success');
      navigate(`/lists/${cloned.listId}`);
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to clone list', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (listId: string) => {
      await shoppingListsApi.remove(activeHouseholdId!, listId);
      await deleteCachedShoppingList(listId).catch(() => undefined);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.shoppingLists(activeHouseholdId!, tab),
      });
      setDeleteTarget(null);
      showToast('Shopping list deleted', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to delete list', 'error');
    },
  });

  const openCreateModal = () => {
    const defaultName = `${activeHousehold?.name ?? 'Groceries'} - ${todayIsoDate()}`;
    setNewName(defaultName);
    setNewStoreId(attachedStores[0]?.storeId ?? '');
    setCreateOpen(true);
  };

  const openCloneModal = (list: ShoppingList) => {
    setCloneTarget(list);
    setCloneName(`${activeHousehold?.name ?? 'Groceries'} - ${todayIsoDate()}`);
  };

  if (!activeHouseholdId) {
    return (
      <EmptyState
        icon={<ShoppingBasket className="h-6 w-6" />}
        title="No household selected"
        description="Create or join a household from the sidebar or Household page to start managing shopping lists."
        action={
          <Link
            to="/household"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Go to Household
          </Link>
        }
      />
    );
  }

  const lists = listsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Shopping Lists</h1>
          <p className="text-sm text-slate-500">{activeHousehold?.name}</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            data-testid="new-list-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>New list</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ACTIVE'}
          onClick={() => setTab('ACTIVE')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            tab === 'ACTIVE'
              ? 'bg-white text-emerald-800 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShoppingBasket className="h-4 w-4" />
          Active
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ARCHIVED'}
          onClick={() => setTab('ARCHIVED')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            tab === 'ARCHIVED'
              ? 'bg-white text-emerald-800 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Archive className="h-4 w-4" />
          Archived
        </button>
      </div>

      {listsQuery.isLoading ? (
        <PageSpinner label="Loading lists..." />
      ) : lists.length === 0 ? (
        <EmptyState
          icon={tab === 'ACTIVE' ? <ShoppingBasket className="h-6 w-6" /> : <Archive className="h-6 w-6" />}
          title={tab === 'ACTIVE' ? 'No active shopping lists' : 'No archived lists yet'}
          description={
            tab === 'ACTIVE'
              ? canManage
                ? 'Create a shopping list for your next trip or push low pantry staples.'
                : 'No active shopping lists have been shared yet.'
              : 'Completed shopping trips will appear here so you can review or clone them.'
          }
          action={
            tab === 'ACTIVE' && canManage ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                Create first list
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {lists.map((list) => {
            const items = Object.values(list.items ?? {});
            const total = items.length;
            const purchased = items.filter((i) => i.isPurchased).length;
            const pct = total > 0 ? Math.round((purchased / total) * 100) : 0;
            const storeName = list.targetStoreId ? storeMap.get(list.targetStoreId) : null;

            return (
              <div
                key={list.listId}
                data-testid={`list-card-${list.listId}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
              >
                <Link to={`/lists/${list.listId}`} className="block">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900 group-hover:text-emerald-800">
                      {list.name}
                    </h2>
                    <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 group-hover:text-emerald-500" />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {storeName && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-medium text-teal-800">
                        <StoreIcon className="h-3 w-3" />
                        {storeName}
                      </span>
                    )}
                    <span>
                      {purchased} / {total} purchased
                    </span>
                    {list.completedAt && (
                      <span>· Archived {list.completedAt.slice(0, 10)}</span>
                    )}
                  </div>

                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Link>

                {canManage && (
                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-2.5">
                    {tab === 'ARCHIVED' && (
                      <button
                        type="button"
                        onClick={() => openCloneModal(list)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Clone to active
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(list)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                      aria-label={`Delete ${list.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create list modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New shopping list"
        subtitle="Pick a target store for aisle-grouped shopping."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({
              name: newName.trim() || undefined,
              targetStoreId: newStoreId || null,
            });
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">List name</label>
            <input
              type="text"
              required
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`${activeHousehold?.name ?? 'Groceries'} - ${todayIsoDate()}`}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Target store (optional)
            </label>
            <select
              value={newStoreId}
              onChange={(e) => setNewStoreId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">No target store</option>
              {attachedStores.length > 0 && (
                <optgroup label="Attached to household">
                  {attachedStores.map((s) => (
                    <option key={s.storeId} value={s.storeId}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherStores.length > 0 && (
                <optgroup label="Other visible stores">
                  {otherStores.map((s) => (
                    <option key={s.storeId} value={s.storeId}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {createMutation.isPending ? 'Creating...' : 'Create list'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Clone list modal */}
      <Modal
        open={Boolean(cloneTarget)}
        onClose={() => setCloneTarget(null)}
        title="Clone shopping list"
        subtitle={
          cloneTarget
            ? `Creates a fresh active list from "${cloneTarget.name}" with all items unticked.`
            : undefined
        }
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!cloneTarget) return;
            cloneMutation.mutate({
              listId: cloneTarget.listId,
              name: cloneName.trim() || undefined,
            });
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">New list name</label>
            <input
              type="text"
              autoFocus
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCloneTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={cloneMutation.isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {cloneMutation.isPending ? 'Cloning...' : 'Clone list'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.listId)}
        title="Delete shopping list?"
        message={`This permanently removes "${deleteTarget?.name ?? ''}". Catalog items will remain intact.`}
        confirmLabel="Delete list"
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}

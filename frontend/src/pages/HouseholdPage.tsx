import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Home, Plus, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { householdsApi } from '../api/endpoints';
import type { HouseholdRole } from '../api/types';
import { useAuth } from '../hooks/useAuth';
import { useHousehold } from '../hooks/useHousehold';
import { queryKeys, useHouseholdDetailQuery } from '../hooks/useQueries';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { PageSpinner } from '../components/Spinner';
import { useToast } from '../components/Toast';

export function HouseholdPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user } = useAuth();
  const {
    activeHouseholdId,
    canAdmin,
    setActiveHouseholdId,
    refetchHouseholds,
  } = useHousehold();

  const detailQuery = useHouseholdDetailQuery(activeHouseholdId);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');

  const [renameDraft, setRenameDraft] = useState('');
  const [renameEditing, setRenameEditing] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<HouseholdRole>('SHOPPER');

  const [deleteOpen, setDeleteOpen] = useState(false);

  const detail = detailQuery.data;
  const members = Object.values(detail?.members ?? {}).sort((a, b) =>
    (a.displayName || a.email).localeCompare(b.displayName || b.email)
  );

  const createMutation = useMutation({
    mutationFn: (name: string) => householdsApi.create(name),
    onSuccess: async (created) => {
      await refetchHouseholds();
      setActiveHouseholdId(created.householdId);
      setNewName('');
      setCreateOpen(false);
      showToast(`Created "${created.name}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to create household', 'error');
    },
  });

  const renameMutation = useMutation({
    mutationFn: (name: string) => householdsApi.rename(activeHouseholdId!, name),
    onSuccess: async (updated) => {
      setRenameEditing(false);
      await refetchHouseholds();
      queryClient.setQueryData(queryKeys.householdDetail(activeHouseholdId!), updated);
      showToast(`Renamed to "${updated.name}"`, 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to rename household', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => householdsApi.remove(activeHouseholdId!),
    onSuccess: async () => {
      setDeleteOpen(false);
      await refetchHouseholds();
      showToast('Household deleted', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to delete household', 'error');
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () => householdsApi.inviteMember(activeHouseholdId!, inviteEmail.trim(), inviteRole),
    onSuccess: (updated) => {
      setInviteEmail('');
      queryClient.setQueryData(queryKeys.householdDetail(activeHouseholdId!), updated);
      void refetchHouseholds();
      showToast('Member invited', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to invite member', 'error');
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberUserId, role }: { memberUserId: string; role: HouseholdRole }) =>
      householdsApi.updateMemberRole(activeHouseholdId!, memberUserId, role),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.householdDetail(activeHouseholdId!), updated);
      showToast('Member role updated', 'success');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to update role', 'error');
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberUserId: string) =>
      householdsApi.removeMember(activeHouseholdId!, memberUserId),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.householdDetail(activeHouseholdId!), updated);
      void refetchHouseholds();
      showToast('Member removed', 'info');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Failed to remove member', 'error');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Household</h1>
          <p className="text-sm text-slate-500">Manage workspace settings and member roles</p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          New household
        </button>
      </div>

      {!activeHouseholdId ? (
        <EmptyState
          icon={<Home className="h-6 w-6" />}
          title="No household yet"
          description="Create your first household to start sharing shopping lists and pantry staples."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Create household
            </button>
          }
        />
      ) : detailQuery.isLoading ? (
        <PageSpinner label="Loading household..." />
      ) : detail ? (
        <div className="space-y-5">
          {/* Household overview */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {renameEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!renameDraft.trim()) return;
                    renameMutation.mutate(renameDraft.trim());
                  }}
                  className="flex flex-1 gap-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={renameMutation.isPending}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenameEditing(false)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{detail.name}</h2>
                  <p className="text-xs text-slate-500">
                    {members.length} member{members.length === 1 ? '' : 's'} ·{' '}
                    {(detail.attachedStoreIds ?? []).length} attached store
                    {(detail.attachedStoreIds ?? []).length === 1 ? '' : 's'}
                  </p>
                </div>
              )}

              {canAdmin && !renameEditing && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(detail.name);
                      setRenameEditing(true);
                    }}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Members */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
                Members
              </h2>
            </div>

            {canAdmin && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!inviteEmail.trim()) return;
                  inviteMutation.mutate();
                }}
                className="mb-4 flex flex-col gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row"
              >
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite by email..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
                <select
                  aria-label="Invited member role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as HouseholdRole)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="SHOPPER">SHOPPER</option>
                  <option value="MANAGER">MANAGER</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
                <button
                  type="submit"
                  disabled={inviteMutation.isPending || !inviteEmail.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  Invite
                </button>
              </form>
            )}

            <ul className="divide-y divide-slate-100">
              {members.map((member) => {
                const isSelf = member.userId === user?.userId;
                return (
                  <li
                    key={member.userId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                        {(member.displayName || member.email || '?').slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {member.displayName || member.email}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-slate-400">(you)</span>
                          )}
                        </div>
                        <div className="truncate text-xs text-slate-500">{member.email}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canAdmin ? (
                        <select
                          aria-label={`Role for ${member.email}`}
                          value={member.role}
                          disabled={roleMutation.isPending}
                          onChange={(e) =>
                            roleMutation.mutate({
                              memberUserId: member.userId,
                              role: e.target.value as HouseholdRole,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="MANAGER">MANAGER</option>
                          <option value="SHOPPER">SHOPPER</option>
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          <Shield className="h-3 w-3" />
                          {member.role}
                        </span>
                      )}

                      {canAdmin && !isSelf && (
                        <button
                          type="button"
                          onClick={() => removeMemberMutation.mutate(member.userId)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${member.email}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      ) : null}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create household"
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            createMutation.mutate(newName.trim());
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Weekend Cabin"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || !newName.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {createMutation.isPending ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete household?"
        message={`This permanently deletes "${detail?.name ?? ''}" and removes member access.`}
        confirmLabel="Delete household"
        isPending={deleteMutation.isPending}
      />
    </div>
  );
}

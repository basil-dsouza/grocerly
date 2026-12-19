import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  CloudOff,
  Home,
  LogOut,
  Package,
  RefreshCw,
  ShoppingBasket,
  Store as StoreIcon,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useHousehold } from '../hooks/useHousehold';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { ConflictBanner } from './ConflictBanner';
import { Modal } from './Modal';
import { householdsApi } from '../api/endpoints';
import { useToast } from './Toast';

interface NavItem {
  to: string;
  label: string;
  icon: typeof ShoppingBasket;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/lists', label: 'Lists', icon: ShoppingBasket },
  { to: '/pantry', label: 'Pantry', icon: Package },
  { to: '/catalog', label: 'Catalog', icon: BookOpen },
  { to: '/stores', label: 'Stores', icon: StoreIcon },
  { to: '/household', label: 'Household', icon: Home },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const {
    households,
    activeHousehold,
    activeHouseholdId,
    myRole,
    setActiveHouseholdId,
    refetchHouseholds,
  } = useHousehold();
  const { isOnline, isSyncing, pendingCount, triggerSync } = useSyncStatus();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [createHhOpen, setCreateHhOpen] = useState(false);
  const [newHhName, setNewHhName] = useState('');
  const [creatingHh, setCreatingHh] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newHhName.trim();
    if (!trimmed) return;
    setCreatingHh(true);
    try {
      const created = await householdsApi.create(trimmed);
      await refetchHouseholds();
      setActiveHouseholdId(created.householdId);
      setNewHhName('');
      setCreateHhOpen(false);
      showToast(`Created household "${created.name}"`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create household', 'error');
    } finally {
      setCreatingHh(false);
    }
  };

  const syncBadge = (
    <button
      type="button"
      onClick={() => {
        if (isOnline && pendingCount > 0) void triggerSync();
      }}
      data-testid="sync-status-badge"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
        !isOnline
          ? 'bg-amber-100 text-amber-900'
          : isSyncing
            ? 'bg-sky-100 text-sky-900'
            : pendingCount > 0
              ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
              : 'bg-emerald-50 text-emerald-800'
      }`}
      title={
        !isOnline
          ? 'Offline — changes are queued locally'
          : pendingCount > 0
            ? `${pendingCount} pending change(s) — tap to sync`
            : 'Online & synced'
      }
    >
      {!isOnline ? (
        <CloudOff className="h-3.5 w-3.5" />
      ) : isSyncing ? (
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Wifi className="h-3.5 w-3.5" />
      )}
      <span>
        {!isOnline
          ? pendingCount > 0
            ? `Offline · ${pendingCount}`
            : 'Offline'
          : isSyncing
            ? 'Syncing...'
            : pendingCount > 0
              ? `Pending · ${pendingCount}`
              : 'Online'}
      </span>
    </button>
  );

  const householdSelect = (
    <div className="relative min-w-0">
      <select
        aria-label="Select household"
        data-testid="household-selector"
        value={activeHouseholdId ?? ''}
        onChange={(e) => {
          if (e.target.value === '__create__') {
            setCreateHhOpen(true);
            return;
          }
          setActiveHouseholdId(e.target.value);
        }}
        className="w-full appearance-none truncate rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-3 pr-8 text-sm font-medium text-slate-800 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
      >
        {households.length === 0 && <option value="">No household</option>}
        {households.map((hh) => (
          <option key={hh.householdId} value={hh.householdId}>
            {hh.name}
          </option>
        ))}
        <option value="__create__">+ New household...</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
  );

  const roleBadgeClass =
    myRole === 'ADMIN'
      ? 'bg-emerald-100 text-emerald-800'
      : myRole === 'MANAGER'
        ? 'bg-teal-100 text-teal-800'
        : 'bg-slate-100 text-slate-700';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
            <ShoppingBasket className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900">Grocerly</div>
            <div className="text-[11px] font-medium text-slate-400">Household groceries</div>
          </div>
        </div>

        <div className="px-4 pb-3">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Household
          </label>
          {householdSelect}
          {myRole && (
            <div className="mt-2 flex items-center justify-between">
              <span
                data-testid="current-role-badge"
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${roleBadgeClass}`}
              >
                {user?.superAdmin ? 'SUPER_ADMIN' : myRole}
              </span>
              {syncBadge}
            </div>
          )}
          {!myRole && <div className="mt-2">{syncBadge}</div>}
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
              {(user?.displayName || user?.email || '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-900">
                {user?.displayName || 'Member'}
              </div>
              <div className="truncate text-xs text-slate-500">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur md:hidden safe-top">
          <div className="flex items-center gap-2 px-3 py-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
              <ShoppingBasket className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">{householdSelect}</div>
            {syncBadge}
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          {activeHousehold && myRole && (
            <div className="flex items-center justify-between border-t border-slate-100 px-3 py-1 text-[11px] text-slate-500">
              <span>{user?.displayName}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${roleBadgeClass}`}>
                {user?.superAdmin ? 'SUPER_ADMIN' : myRole}
              </span>
            </div>
          )}
        </header>

        <ConflictBanner />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 md:px-8 md:pb-10 md:pt-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden safe-bottom"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition ${
                  isActive ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                      isActive ? 'bg-emerald-50 text-emerald-700' : ''
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <Modal
        open={createHhOpen}
        onClose={() => setCreateHhOpen(false)}
        title="Create household"
        subtitle="Start a new shared grocery workspace."
        size="sm"
      >
        <form onSubmit={handleCreateHousehold} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Household name</label>
            <input
              type="text"
              required
              autoFocus
              value={newHhName}
              onChange={(e) => setNewHhName(e.target.value)}
              placeholder="e.g. Smith Family"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateHhOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingHh || !newHhName.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {creatingHh ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

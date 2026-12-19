import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Database, RefreshCw, Wrench } from 'lucide-react';
import { devApi } from './devApi';
import type { HouseholdRole } from '../api/types';
import { useAuth } from '../hooks/useAuth';
import { useHousehold } from '../hooks/useHousehold';
import { clearOfflineDb } from '../offline/db';
import { useToast } from '../components/Toast';

export default function DevToolbar() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { activeHouseholdId } = useHousehold();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  const personasQuery = useQuery({
    queryKey: ['dev', 'personas'],
    queryFn: devApi.listPersonas,
    retry: false,
    staleTime: 60_000,
  });

  const personas = personasQuery.data ?? [];

  const handleSwitch = async (
    userId: string,
    role?: HouseholdRole | null,
    superAdmin?: boolean
  ) => {
    setBusy(true);
    try {
      await devApi.switchPersona({
        userId,
        householdId: activeHouseholdId ?? undefined,
        role: role ?? undefined,
        superAdmin,
      });
      await queryClient.invalidateQueries();
      showToast(`Switched persona to ${userId}${role ? ` (${role})` : ''}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to switch persona', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSeed = async () => {
    setBusy(true);
    try {
      await devApi.seed();
      await clearOfflineDb().catch(() => undefined);
      await queryClient.invalidateQueries();
      showToast('Seeded sample household data', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Seed failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="dev-toolbar"
      className="fixed bottom-16 right-3 z-40 md:bottom-4 md:left-4 md:right-auto"
    >
      {expanded ? (
        <div className="w-72 rounded-2xl border border-violet-300 bg-slate-900/95 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur">
          <div className="flex items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-1.5 font-semibold text-violet-300">
              <Wrench className="h-3.5 w-3.5" />
              <span>DEV Persona Switcher</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Collapse dev toolbar"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2">
            <div>
              <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                Active user
              </label>
              <select
                aria-label="Switch dev persona"
                data-testid="dev-persona-select"
                disabled={busy}
                value={user?.userId ?? ''}
                onChange={(e) => {
                  const p = personas.find((x) => x.userId === e.target.value);
                  if (p) {
                    void handleSwitch(p.userId, p.role ?? p.defaultRole ?? undefined, p.superAdmin);
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-400"
              >
                {personas.length === 0 && (
                  <option value={user?.userId ?? ''}>{user?.displayName ?? 'None'}</option>
                )}
                {personas.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.displayName} ({p.superAdmin ? 'SUPER_ADMIN' : p.role ?? p.defaultRole ?? 'USER'})
                  </option>
                ))}
              </select>
            </div>

            {user && (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-400">
                  Switch role for {user.displayName}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['ADMIN', 'MANAGER', 'SHOPPER'] as HouseholdRole[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      disabled={busy}
                      data-testid={`dev-role-${role.toLowerCase()}`}
                      onClick={() => void handleSwitch(user.userId, role, false)}
                      className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-violet-600 hover:text-white disabled:opacity-50"
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSeed()}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {busy ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Database className="h-3 w-3" />}
                Seed
              </button>
              <Link
                to="/dev"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-center font-semibold text-slate-200 hover:bg-slate-700"
              >
                Open /dev
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          data-testid="dev-toolbar-toggle"
          className="inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-violet-200 shadow-lg backdrop-blur hover:bg-slate-800"
        >
          <Wrench className="h-3.5 w-3.5" />
          <span>DEV</span>
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

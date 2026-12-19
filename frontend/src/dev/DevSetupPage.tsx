import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Database, RefreshCw, Shield, Trash2, UserCheck, Wrench } from 'lucide-react';
import { devApi, type DevPersona } from './devApi';
import type { HouseholdRole } from '../api/types';
import { useAuth } from '../hooks/useAuth';
import { useHousehold } from '../hooks/useHousehold';
import { clearOfflineDb } from '../offline/db';
import { useToast } from '../components/Toast';

export default function DevSetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { activeHouseholdId } = useHousehold();
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const personasQuery = useQuery({
    queryKey: ['dev', 'personas'],
    queryFn: devApi.listPersonas,
    retry: false,
  });

  const runAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const res = await fn();
      setLastResult(`${label}: ${JSON.stringify(res ?? { ok: true }, null, 2)}`);
      await queryClient.invalidateQueries();
      showToast(`${label} complete`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${label} failed`;
      setLastResult(`${label} ERROR: ${msg}`);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchPersona = (persona: DevPersona, roleOverride?: HouseholdRole) =>
    runAction(`Switched to ${persona.displayName}`, async () => {
      const res = await devApi.switchPersona({
        userId: persona.userId,
        householdId: persona.householdId ?? activeHouseholdId ?? undefined,
        role: roleOverride ?? persona.role ?? persona.defaultRole ?? undefined,
        superAdmin: persona.superAdmin,
      });
      await queryClient.invalidateQueries();
      return res;
    });

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 px-2.5 py-0.5 text-xs font-semibold text-violet-300">
              <Wrench className="h-3.5 w-3.5" />
              Local Development Only
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Grocerly Dev Setup</h1>
            <p className="text-sm text-slate-400">
              This route is gated behind <code>import.meta.env.DEV</code> and completely removed from production builds.
            </p>
          </div>
          <Link
            to="/lists"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Open App
          </Link>
        </div>

        {/* Seed & Reset */}
        <section className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={busy}
            data-testid="dev-seed-btn"
            onClick={() =>
              void runAction('Seed database', async () => {
                const res = await devApi.seed();
                await clearOfflineDb().catch(() => undefined);
                return res;
              })
            }
            className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-left transition hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold text-emerald-200">Seed Sample Data</div>
              <div className="text-xs text-emerald-300/70">
                Populate household, catalog, pantry, stores &amp; lists
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="dev-reset-btn"
            onClick={() =>
              void runAction('Reset emulator', async () => {
                const res = await devApi.reset();
                await clearOfflineDb().catch(() => undefined);
                localStorage.removeItem('grocerly.activeHouseholdId');
                localStorage.removeItem('grocerly.lastHouseholds');
                localStorage.removeItem('grocerly.lastUser');
                return res;
              })
            }
            className="flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-left transition hover:bg-rose-500/20 disabled:opacity-50"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold text-rose-200">Reset Emulator</div>
              <div className="text-xs text-rose-300/70">
                Wipe local Firestore Emulator &amp; IndexedDB cache
              </div>
            </div>
          </button>
        </section>

        {/* Personas */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
              <UserCheck className="h-4 w-4 text-violet-400" />
              Switch Persona
            </h2>
            {user && (
              <span className="text-xs text-slate-400">
                Active: <strong className="text-white">{user.displayName}</strong>
              </span>
            )}
          </div>

          {personasQuery.isLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-slate-400">
              <RefreshCw className="h-4 w-4 animate-spin" /> Loading personas...
            </div>
          ) : (personasQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-400">
              No personas returned. Make sure the backend is running with <code>local</code> profile and click Seed.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {(personasQuery.data ?? []).map((p) => (
                <div
                  key={p.userId}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">{p.displayName}</div>
                      <div className="truncate text-xs text-slate-400">{p.email}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                      <Shield className="h-3 w-3" />
                      {p.superAdmin ? 'SUPER_ADMIN' : p.role ?? p.defaultRole ?? 'USER'}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      data-testid={`switch-persona-${p.userId}`}
                      onClick={async () => {
                        await handleSwitchPersona(p);
                        navigate('/lists');
                      }}
                      className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                    >
                      Use persona
                    </button>
                    {(['ADMIN', 'MANAGER', 'SHOPPER'] as HouseholdRole[]).map((role) => (
                      <button
                        key={role}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSwitchPersona(p, role)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                      >
                        as {role}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {lastResult && (
          <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-emerald-300">
            {lastResult}
          </pre>
        )}
      </div>
    </div>
  );
}

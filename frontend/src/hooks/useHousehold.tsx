import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { isNetworkError } from '../api/client';
import { householdsApi } from '../api/endpoints';
import type { HouseholdRole, HouseholdSummary } from '../api/types';
import { useAuth } from './useAuth';

const ACTIVE_HH_KEY = 'grocerly.activeHouseholdId';
const CACHED_HH_KEY = 'grocerly.lastHouseholds';

function readCachedHouseholds(): HouseholdSummary[] {
  try {
    const raw = localStorage.getItem(CACHED_HH_KEY);
    return raw ? (JSON.parse(raw) as HouseholdSummary[]) : [];
  } catch {
    return [];
  }
}

function writeCachedHouseholds(households: HouseholdSummary[]) {
  try {
    localStorage.setItem(CACHED_HH_KEY, JSON.stringify(households));
  } catch {
    // Ignore storage errors
  }
}

interface HouseholdContextValue {
  households: HouseholdSummary[];
  activeHousehold: HouseholdSummary | null;
  activeHouseholdId: string | null;
  myRole: HouseholdRole | null;
  canManage: boolean;
  canAdmin: boolean;
  isLoading: boolean;
  setActiveHouseholdId: (id: string) => void;
  refetchHouseholds: () => Promise<unknown>;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_HH_KEY);
    } catch {
      return null;
    }
  });

  const query = useQuery<HouseholdSummary[]>({
    queryKey: ['households', user?.userId],
    enabled: Boolean(user),
    networkMode: 'always',
    queryFn: async () => {
      try {
        const list = await householdsApi.list();
        writeCachedHouseholds(list);
        return list;
      } catch (err) {
        if (isNetworkError(err)) {
          return readCachedHouseholds();
        }
        throw err;
      }
    },
    staleTime: 30_000,
  });

  const households = query.data ?? [];

  const activeHousehold = useMemo(() => {
    if (households.length === 0) return null;
    return households.find((h) => h.householdId === selectedId) ?? households[0];
  }, [households, selectedId]);

  const setActiveHouseholdId = useCallback((id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(ACTIVE_HH_KEY, id);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (activeHousehold && activeHousehold.householdId !== selectedId) {
      setActiveHouseholdId(activeHousehold.householdId);
    }
  }, [activeHousehold, selectedId, setActiveHouseholdId]);

  const myRole: HouseholdRole | null = user?.superAdmin
    ? 'ADMIN'
    : activeHousehold?.myRole ?? null;
  const canAdmin = Boolean(user?.superAdmin || myRole === 'ADMIN');
  const canManage = Boolean(user?.superAdmin || myRole === 'ADMIN' || myRole === 'MANAGER');

  const value = useMemo<HouseholdContextValue>(
    () => ({
      households,
      activeHousehold,
      activeHouseholdId: activeHousehold?.householdId ?? null,
      myRole,
      canManage,
      canAdmin,
      isLoading: query.isLoading,
      setActiveHouseholdId,
      refetchHouseholds: query.refetch,
    }),
    [
      households,
      activeHousehold,
      myRole,
      canManage,
      canAdmin,
      query.isLoading,
      query.refetch,
      setActiveHouseholdId,
    ]
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold() {
  const ctx = useContext(HouseholdContext);
  if (!ctx) {
    throw new Error('useHousehold must be used within HouseholdProvider');
  }
  return ctx;
}

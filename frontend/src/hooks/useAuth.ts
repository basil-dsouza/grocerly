import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, isNetworkError } from '../api/client';
import { authApi } from '../api/endpoints';
import type { AuthUser } from '../api/types';
import { clearOfflineDb } from '../offline/db';

const CACHED_USER_KEY = 'grocerly.lastUser';

function readCachedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: AuthUser | null) {
  try {
    if (user) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function useAuth() {
  const queryClient = useQueryClient();

  const query = useQuery<AuthUser | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const user = await authApi.me();
        writeCachedUser(user);
        return user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          writeCachedUser(null);
          return null;
        }
        if (isNetworkError(err)) {
          return readCachedUser();
        }
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
    networkMode: 'always',
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      try {
        await authApi.logout();
      } catch {
        // Proceed with local cleanup even if offline
      }
      writeCachedUser(null);
      localStorage.removeItem('grocerly.activeHouseholdId');
      localStorage.removeItem('grocerly.lastHouseholds');
      await clearOfflineDb().catch(() => undefined);
    },
    onSuccess: () => {
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.clear();
    },
  });

  return {
    user: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    logout: () => logoutMutation.mutateAsync(),
  };
}

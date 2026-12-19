import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './hooks/useAuth';
import { HouseholdProvider } from './hooks/useHousehold';
import { queryKeys } from './hooks/useQueries';
import { syncEngine } from './offline/syncEngine';
import { ToastProvider } from './components/Toast';
import { AppShell } from './components/AppShell';
import { PageSpinner } from './components/Spinner';
import { LoginPage } from './pages/LoginPage';
import { ShoppingListsPage } from './pages/ShoppingListsPage';
import { ShoppingListDetailPage } from './pages/ShoppingListDetailPage';
import { PantryPage } from './pages/PantryPage';
import { CatalogPage } from './pages/CatalogPage';
import { StoresPage } from './pages/StoresPage';
import { HouseholdPage } from './pages/HouseholdPage';

const DevToolbar = import.meta.env.DEV ? lazy(() => import('./dev/DevToolbar')) : null;
const DevSetupPage = import.meta.env.DEV ? lazy(() => import('./dev/DevSetupPage')) : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function SyncBridge() {
  const qc = useQueryClient();

  useEffect(() => {
    const stopInit = syncEngine.init();
    const stopAfter = syncEngine.onAfterSync((touched) => {
      const seenHh = new Set<string>();
      for (const entry of touched) {
        void qc.invalidateQueries({
          queryKey: queryKeys.shoppingList(entry.householdId, entry.listId),
        });
        if (!seenHh.has(entry.householdId)) {
          seenHh.add(entry.householdId);
          void qc.invalidateQueries({
            queryKey: queryKeys.shoppingLists(entry.householdId, 'ACTIVE'),
          });
        }
      }
    });

    return () => {
      stopAfter();
      stopInit();
    };
  }, [qc]);

  return null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <PageSpinner label="Loading Grocerly..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <HouseholdProvider>
            <SyncBridge />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {import.meta.env.DEV && DevSetupPage && (
                <Route
                  path="/dev"
                  element={
                    <Suspense
                      fallback={
                        <div className="flex min-h-screen items-center justify-center bg-slate-950">
                          <PageSpinner label="Loading dev setup..." />
                        </div>
                      }
                    >
                      <DevSetupPage />
                    </Suspense>
                  }
                />
              )}
              <Route
                path="/lists"
                element={
                  <RequireAuth>
                    <ShoppingListsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/lists/:listId"
                element={
                  <RequireAuth>
                    <ShoppingListDetailPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/pantry"
                element={
                  <RequireAuth>
                    <PantryPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/catalog"
                element={
                  <RequireAuth>
                    <CatalogPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/stores"
                element={
                  <RequireAuth>
                    <StoresPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/household"
                element={
                  <RequireAuth>
                    <HouseholdPage />
                  </RequireAuth>
                }
              />
              <Route path="/" element={<Navigate to="/lists" replace />} />
              <Route path="*" element={<Navigate to="/lists" replace />} />
            </Routes>
            {import.meta.env.DEV && DevToolbar && (
              <Suspense fallback={null}>
                <DevToolbar />
              </Suspense>
            )}
          </HouseholdProvider>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;

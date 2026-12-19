import { Navigate } from 'react-router-dom';
import { CheckCircle2, CloudOff, ShoppingBasket, Store } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { PageSpinner } from '../components/Spinner';

export function LoginPage() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <PageSpinner label="Checking session..." />
      </div>
    );
  }

  if (user) {
    return <Navigate to="/lists" replace />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-8 shadow-xl shadow-emerald-900/5">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/20">
            <ShoppingBasket className="h-9 w-9" />
          </div>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900">Grocerly</h1>
          <p className="mt-2 text-sm text-slate-600">
            Smart household grocery lists built for fast, one-handed shopping—even when supermarket signal drops.
          </p>
        </div>

        <div className="mt-7 space-y-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
          <div className="flex items-start gap-3">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Offline-first ticking with automatic sync when you reconnect.</span>
          </div>
          <div className="flex items-start gap-3">
            <Store className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Group items by each store&apos;s aisle layout for quicker trips.</span>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Shared household pantry staples and role-based access.</span>
          </div>
        </div>

        <a
          href="/oauth2/authorization/google"
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#fff"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
            />
          </svg>
          <span>Continue with Google</span>
        </a>

        <p className="mt-4 text-center text-xs text-slate-400">
          Secure session using HTTP-only JWT cookie.
        </p>
      </div>
    </div>
  );
}

'use client';

import type { AuthStatePayload } from '@dcam/contracts';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { ApiClientError, registerSessionExpiredHandler } from '@/lib/api-client';
import { authKeys, fetchAuthMe, logoutCurrent } from './auth-api';

export type AuthSessionState = 'loading' | 'authenticated' | 'unauthenticated' | 'expired';

export interface AuthContextValue {
  status: AuthSessionState;
  authState: AuthStatePayload | null;
  hasPermission: (permissionKey: string) => boolean;
  setAuthenticatedState: (state: AuthStatePayload) => void;
  invalidateAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [sessionExpired, setSessionExpired] = React.useState(false);

  const meQuery = useQuery({
    queryKey: authKeys.me(),
    queryFn: ({ signal }) => fetchAuthMe(signal),
    retry: false,
    staleTime: 30_000,
  });

  React.useEffect(() => {
    registerSessionExpiredHandler(() => {
      setSessionExpired(true);
      queryClient.setQueryData(authKeys.me(), null);
    });
    return () => registerSessionExpiredHandler(null);
  }, [queryClient]);

  const authState = meQuery.data ?? null;

  let status: AuthSessionState = 'unauthenticated';
  if (meQuery.isPending) {
    status = 'loading';
  } else if (authState) {
    status = 'authenticated';
  } else if (sessionExpired) {
    status = 'expired';
  } else if (meQuery.error instanceof ApiClientError && meQuery.error.status === 401) {
    status = 'unauthenticated';
  }

  const permissionSet = React.useMemo(
    () => new Set(authState?.activePermissions ?? []),
    [authState?.activePermissions],
  );

  const hasPermission = React.useCallback(
    (permissionKey: string) => permissionSet.has(permissionKey),
    [permissionSet],
  );

  const setAuthenticatedState = React.useCallback(
    (nextState: AuthStatePayload) => {
      setSessionExpired(false);
      queryClient.setQueryData(authKeys.me(), nextState);
    },
    [queryClient],
  );

  const invalidateAuth = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: authKeys.all });
  }, [queryClient]);

  const signOut = React.useCallback(async () => {
    try {
      await logoutCurrent();
    } catch {
      // Clear local query state regardless of network failure.
    } finally {
      setSessionExpired(false);
      queryClient.removeQueries({ queryKey: authKeys.all });
      queryClient.setQueryData(authKeys.me(), null);
    }
  }, [queryClient]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      authState,
      hasPermission,
      setAuthenticatedState,
      invalidateAuth,
      signOut,
    }),
    [status, authState, hasPermission, setAuthenticatedState, invalidateAuth, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOptionalAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (ctx) {
    return ctx;
  }
  return {
    status: 'unauthenticated',
    authState: null,
    hasPermission: () => false,
    setAuthenticatedState: () => undefined,
    invalidateAuth: async () => undefined,
    signOut: async () => undefined,
  };
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

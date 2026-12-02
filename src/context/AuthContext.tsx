/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createRestAPIClient, type mastodon } from 'masto';
import {
  beginGuestBrowsing,
  endGuestBrowsing,
  getGuestInstance,
  getMastodonCredentials,
  listAccounts,
  logoutMastodon as logoutAuth,
  switchActiveAccount,
  type MastodonCredentials,
  type StoredAccount,
} from '../utils/auth';
import { onUnauthorized } from '../utils/apiErrors';
import { STORAGE_KEYS } from '../utils/storage';

type MastoClient = mastodon.rest.Client;

interface AuthContextValue {
  credentials: MastodonCredentials | null;
  /** Authenticated client; null for guests, so per-user queries stay disabled. */
  client: MastoClient | null;
  /** `client`, or a token-less client for the guest's instance; null when neither exists. */
  readClient: MastoClient | null;
  /** Origin of the instance a signed-out visitor is reading, else null. */
  guestInstance: string | null;
  isGuest: boolean;
  /** Validate an instance address and start reading it without an account. */
  startGuest: (input: string) => Promise<void>;
  stopGuest: () => void;
  accounts: StoredAccount[];
  logout: () => Promise<void>;
  switchAccount: (url: string) => void;
  refresh: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [credentials, setCredentials] = useState<MastodonCredentials | null>(
    () => getMastodonCredentials(),
  );

  // A guest only exists while nobody is signed in.
  const [storedGuest, setStoredGuest] = useState<string | null>(() => getGuestInstance());
  if (credentials && storedGuest) setStoredGuest(null);
  const guestInstance = credentials ? null : storedGuest;

  // Most query keys aren't namespaced by account, so when the active account
  // or guest instance changes (switch, logout, cross-tab, forced re-auth) we
  // must drop the whole React Query cache, or the previous session's
  // threads/boards/tags bleed into the new one. Guest and member scopes differ
  // even on one instance: guest reads lack the viewer's own flags.
  const scope = credentials
    ? `member:${credentials.url}`
    : guestInstance
      ? `guest:${guestInstance}`
      : null;
  // Cleared during render, before children read the cache: an effect runs after
  // theirs, so one render would hand the old account's ids to the new client.
  const [clearedScope, setClearedScope] = useState<string | null>(scope);
  if (clearedScope !== scope) {
    queryClient.clear();
    setClearedScope(scope);
  }

  const startGuest = useCallback(async (input: string) => {
    const url = await beginGuestBrowsing(input);
    // null: another tab signed in meanwhile, so pick up its account.
    if (!url) setCredentials(getMastodonCredentials());
    setStoredGuest(url);
  }, []);

  const stopGuest = useCallback(() => {
    endGuestBrowsing();
    setStoredGuest(null);
  }, []);

  const refresh = useCallback(() => {
    setCredentials(getMastodonCredentials());
  }, []);

  const logout = useCallback(async () => {
    const next = await logoutAuth();
    setCredentials(next);
  }, []);

  const switchAccount = useCallback((url: string) => {
    const next = switchActiveAccount(url);
    if (next) setCredentials(next);
  }, []);

  // A 401 signs the active account out (falling back to the next saved account)
  // only if the failing request used the active token; a late 401 from a
  // previous account is ignored. Concurrent 401s for one token run one logout.
  const loggingOutTokenRef = useRef<string | null>(null);
  const activeToken = credentials?.token ?? null;
  useEffect(() => onUnauthorized((token) => {
    if (token !== activeToken || loggingOutTokenRef.current === token) return;
    loggingOutTokenRef.current = token;
    void logoutAuth()
      .then((next) => setCredentials(next))
      .finally(() => {
        loggingOutTokenRef.current = null;
      });
  }), [activeToken]);

  // Cross-tab sync: when another tab logs in or out, mirror the change here.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === null ||
        e.key === STORAGE_KEYS.accounts ||
        e.key === STORAGE_KEYS.activeInstance ||
        e.key === STORAGE_KEYS.guestInstance
      ) {
        setCredentials(getMastodonCredentials());
        setStoredGuest(getGuestInstance());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const client = useMemo<MastoClient | null>(() => {
    if (!credentials) return null;
    return createRestAPIClient({ url: credentials.url, accessToken: credentials.token });
  }, [credentials]);

  const guestClient = useMemo<MastoClient | null>(
    () => (guestInstance ? createRestAPIClient({ url: guestInstance }) : null),
    [guestInstance],
  );
  const readClient = client ?? guestClient;

  // Re-read the saved-account list whenever the active credentials change
  // (login, logout, switch all flow through `credentials`).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const accounts = useMemo<StoredAccount[]>(() => listAccounts(), [credentials]);

  const value = useMemo<AuthContextValue>(
    () => ({
      credentials,
      client,
      readClient,
      guestInstance,
      isGuest: guestInstance !== null,
      startGuest,
      stopGuest,
      accounts,
      logout,
      switchAccount,
      refresh,
    }),
    [credentials, client, readClient, guestInstance, startGuest, stopGuest, accounts, logout, switchAccount, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

import { useQuery } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useSettings, type VisibilityType } from '../context/SettingsContext';
import { requireClient } from './client';
import { browserLanguages, defaultLanguage } from './language';
import { defaultQuotePolicy, type QuotePolicy } from './quotes';
import { qk } from '../hooks/api/queryKeys';

/**
 * The signed-in user's own account. Shared so Header, Thread, and
 * AccountActionMenu use one query (one cache entry, one fetch) instead of
 * re-declaring it. Keyed by instance URL so it resets on account switch.
 */
export function useCurrentUser(enabled = true) {
  const { client, credentials } = useAuth();
  return useQuery<mastodon.v1.AccountCredentials>({
    queryKey: qk.verifyCredentials(credentials?.url),
    queryFn: () => requireClient(client).v1.accounts.verifyCredentials(),
    enabled: !!client && enabled,
    staleTime: 5 * 60_000,
  });
}

/** The tags the signed-in user follows. Shared by Home and the left rail. */
export function useFollowedTags() {
  const { client } = useAuth();
  return useQuery<mastodon.v1.Tag[]>({
    queryKey: qk.followedTags(),
    queryFn: async () => await requireClient(client).v1.followedTags.list(),
    enabled: !!client,
  });
}

/**
 * The user's server-side preferences (default visibility, CW expansion).
 * Keyed by instance URL; a server without the endpoint leaves it undefined.
 */
export function useServerPreferences() {
  const { client, credentials } = useAuth();
  return useQuery<mastodon.v1.Preference>({
    queryKey: qk.preferences(credentials?.url),
    queryFn: () => requireClient(client).v1.preferences.fetch(),
    enabled: !!client,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

/** Visibility new posts start with: the local setting, or the server's when set to 'server'. */
export function useDefaultVisibility(): VisibilityType {
  const { settings } = useSettings();
  const prefs = useServerPreferences().data;
  if (settings.defaultVisibility !== 'server') return settings.defaultVisibility;
  return prefs?.['posting:default:visibility'] ?? 'unlisted';
}

/** Language new posts start with and translations target: the server's setting, else the browser's. */
export function useDefaultLanguage(): string | undefined {
  const prefs = useServerPreferences().data;
  return defaultLanguage(prefs?.['posting:default:language'], browserLanguages());
}

/** Who may quote new posts by default, or null when the server does not say. Fetches only when `enabled`. */
export function useDefaultQuotePolicy(enabled: boolean): QuotePolicy | null {
  const prefs = useServerPreferences().data;
  const user = useCurrentUser(enabled).data;
  return defaultQuotePolicy(prefs, user?.source);
}

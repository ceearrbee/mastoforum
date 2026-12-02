/**
 * Every localStorage/sessionStorage key the app owns. The values are saved user
 * data, so changing one orphans what browsers already hold.
 */
export const STORAGE_KEYS = {
  settings: 'masto_settings',
  watchedThreads: 'watched_threads',
  recentThreads: 'recent_threads',
  boardVisits: 'board_visits',
  threadRead: 'mastoforum_thread_read',
  postCollapse: 'mastoforum_post_collapse',
  markers: 'mastoforum_markers',
  speakers: 'mastoforum_speakers',
  /** Prefix: a draft's thread or board key follows it. */
  draftPrefix: 'mastoforum_draft:',
  // Auth: `accounts` maps origin to StoredAccount and `activeInstance` points at one. The keys from
  // `instance` to `accessToken` are legacy, read once by `migrateLegacyAccount` then deleted.
  instance: 'masto_instance',
  clientId: 'masto_client_id',
  clientSecretKey: 'masto_client_secret',
  accessToken: 'masto_access_token',
  instanceConfig: 'masto_instance_config',
  oauthState: 'masto_oauth_state',
  codeVerifier: 'masto_code_verifier',
  pendingInstance: 'masto_pending_instance',
  pendingClientId: 'masto_pending_client_id',
  pendingClientSecretKey: 'masto_pending_client_secret',
  accounts: 'mastoforum_accounts',
  activeInstance: 'mastoforum_active_instance',
  // Instance a visitor reads without signing in; unused once an account exists.
  guestInstance: 'mastoforum_guest_instance',
} as const;

/** Writes to localStorage; false when the browser refuses (quota full, private mode, disabled). */
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

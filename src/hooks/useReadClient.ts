import { useAuth } from '../context/AuthContext';

/**
 * The client for public reads (tag and public timelines, threads, trends): the
 * signed-in client, or a token-less one while a visitor browses as a guest.
 * Writes and per-user reads keep using `client`, which is null for guests.
 */
export function useReadClient() {
  const { client, readClient } = useAuth();
  return readClient ?? client;
}

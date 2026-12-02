import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useIdempotencyKey } from './useIdempotencyKey';
import { isBoardKeyFor, qk } from './api/queryKeys';
import { createStatusWithLocalFallback } from '../utils/composeStatus';
import { formatFocus } from '../utils/focalPoint';
import { cleanPollOptions, isPollValid } from '../utils/poll';
import { resolveRollCommands } from '../utils/ttrpg/format';
import type { PendingAttachment } from './useAttachments';
import type { PollDraft } from '../components/PollComposer';

/** What the post becomes: a new topic on a board, or a reply in a thread. */
export type PostTarget =
  | { kind: 'topic'; tag: string }
  | { kind: 'reply'; threadId: string; replyToId?: string };

/** The composer's current values, read when the mutation runs. */
export interface PostForm {
  target: PostTarget;
  content: string;
  spoilerText: string;
  visibility: string;
  language: string;
  poll: PollDraft | null;
  /** A `datetime-local` value; empty posts at once. */
  scheduledAt: string;
  sensitive: boolean;
  /** Expand `/roll` commands before posting. */
  tabletop: boolean;
  attachments: PendingAttachment[];
  readyAttachmentIds: string[];
  /** Quote fields for the create call; throws when the server cannot quote. */
  quoteParams: () => Record<string, unknown>;
}

/**
 * Posts the composer: saves alt text and focal points, creates the status (or a
 * scheduled one), then refreshes the board or thread queries. `onSuccess` gets the
 * new status, or null when the server only scheduled it.
 */
export function usePostStatus(
  form: PostForm,
  handlers: {
    onSuccess: (status: mastodon.v1.Status | null) => void;
    onError: (err: unknown) => void;
  },
) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const postKey = useIdempotencyKey();
  const { target } = form;
  const isTopic = target.kind === 'topic';

  return useMutation({
    mutationFn: async () => {
      if (!client) throw new Error('Not authenticated');
      const { content, poll, readyAttachmentIds, attachments } = form;
      if (!content.trim() && readyAttachmentIds.length === 0 && !poll) {
        throw new Error(`${isTopic ? 'Topic' : 'Reply'} needs content, a poll, or an attachment`);
      }
      if (poll && !isPollValid(poll.options)) {
        throw new Error('A poll needs at least two distinct, non-empty options');
      }
      // Don't post media the author described or cropped if that didn't save.
      const toSave = attachments.filter((a) => a.attachmentId && (a.description.trim() || a.focus));
      const saved = await Promise.allSettled(
        toSave.map((a) => {
          const update: { description?: string; focus?: string } = {};
          if (a.description.trim()) update.description = a.description.trim();
          if (a.focus) update.focus = formatFocus(a.focus);
          return client.v1.media.$select(a.attachmentId!).update(update);
        }),
      );
      const failed = toSave
        .filter((_, i) => saved[i].status === 'rejected')
        .map((a) => {
          const what = !a.focus ? 'alt text' : a.description.trim() ? 'alt text and focal point' : 'focal point';
          return `the ${what} for ${a.file.name}`;
        });
      if (failed.length > 0) {
        throw new Error(`Could not save ${failed.join(', ')}. Nothing was posted; try again.`);
      }
      const params: Record<string, unknown> = {
        status: form.tabletop ? resolveRollCommands(content) : content,
        visibility: form.visibility,
        spoilerText: form.spoilerText,
      };
      if (form.language) params.language = form.language;
      if (target.kind === 'reply') params.inReplyToId = target.replyToId ?? target.threadId;
      if (readyAttachmentIds.length > 0) {
        params.mediaIds = readyAttachmentIds;
        if (form.sensitive) params.sensitive = true;
      }
      if (poll) {
        params.poll = {
          options: cleanPollOptions(poll.options),
          expiresIn: poll.expiresIn,
          multiple: poll.multiple,
          hideTotals: poll.hideTotals,
        };
      }
      if (form.scheduledAt) {
        params.scheduledAt = new Date(form.scheduledAt).toISOString();
      }
      Object.assign(params, form.quoteParams());
      return createStatusWithLocalFallback(client, params, postKey.current());
    },
    onSuccess: (result) => {
      // The server returns a ScheduledStatus only when it really deferred the post;
      // a time under 5 minutes away posts at once.
      const status = 'content' in result ? result : null;
      postKey.reset();
      if (target.kind === 'topic') {
        // Board query keys carry the tag as written in the URL; match any case.
        queryClient.invalidateQueries({ predicate: (q) => isBoardKeyFor(q.queryKey, target.tag) });
      } else {
        queryClient.invalidateQueries({ queryKey: qk.thread(target.threadId) });
      }
      handlers.onSuccess(status);
    },
    onError: handlers.onError,
  });
}

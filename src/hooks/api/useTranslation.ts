import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { mastodon } from 'masto';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../utils/apiErrors';
import { requireClient } from '../../utils/client';
import { translationEnabled } from '../../utils/instanceConfig';
import { canTranslate } from '../../utils/language';
import { useDefaultLanguage } from '../../utils/queries';

/**
 * On-demand translation of one post into the reader's language. The result is
 * kept in the hook, so toggling back and forth costs one request, and it is
 * dropped when the post is edited. `available` is false on servers without the
 * translate endpoint, so callers can simply not render the control.
 */
export function useTranslation(status: mastodon.v1.Status) {
  const { client } = useAuth();
  const userLanguage = useDefaultLanguage();
  // `id`, `source` and `lang` record what was translated, so a result is only
  // shown for that post text and target language.
  const [result, setResult] = useState<{
    id: string;
    source: string;
    lang: string;
    translation: mastodon.v1.Translation;
  } | null>(null);
  const [shown, setShown] = useState(false);

  const mutation = useMutation({
    // Variables are captured at click time: an edit that lands mid-request must not adopt the result.
    mutationFn: async (target: { id: string; source: string; lang: string }) => ({
      ...target,
      translation: await requireClient(client).v1.statuses.$select(target.id).translate({ lang: target.lang }),
    }),
    onSuccess: (done) => {
      setResult(done);
      setShown(true);
    },
  });

  const translation =
    result?.id === status.id && result.source === status.content && result.lang === userLanguage
      ? result.translation
      : null;
  return {
    available: canTranslate(status, userLanguage, translationEnabled()),
    /** The translation on display, or null while the original is shown. */
    active: shown ? translation : null,
    targetLanguage: userLanguage,
    pending: mutation.isPending,
    error: mutation.isError ? errorMessage(mutation.error, 'Translation failed') : '',
    toggle: () => {
      if (translation) setShown((on) => !on);
      else if (userLanguage) mutation.mutate({ id: status.id, source: status.content, lang: userLanguage });
    },
  };
}

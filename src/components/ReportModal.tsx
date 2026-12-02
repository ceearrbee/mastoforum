import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Checkbox,
  CheckboxGroup,
  InlineNotification,
  Modal,
  RadioButton,
  RadioButtonGroup,
  TextArea,
} from '@carbon/react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { requireClient } from '../utils/client';
import { errorMessage } from '../utils/apiErrors';
import { domainOf } from '../utils/handles';
import { previewText } from '../utils/status';
import { pushToast } from '../utils/toast';
import { qk } from '../hooks/api/queryKeys';
import styles from './ReportModal.module.css';

const COMMENT_MAX = 1000;
const PREVIEW_CHARS = 120;
const RECENT_POSTS = 10;

const CATEGORIES: ReadonlyArray<{ value: mastodon.v1.ReportCategory; label: string }> = [
  { value: 'spam', label: 'Spam' },
  { value: 'legal', label: 'Illegal content' },
  { value: 'violation', label: 'Breaks server rules' },
  { value: 'other', label: 'Something else' },
];

interface Props {
  account: Pick<mastodon.v1.Account, 'id' | 'acct'>;
  /** The post the dialog was opened from; it starts selected. */
  status?: mastodon.v1.Status;
  onClose: () => void;
}

/**
 * Carbon dialog that files a report: category (with the instance's rules for a
 * rule violation), the posts to attach, a comment, and whether to forward a
 * remote account's report to its server. Mount it only while open: the form
 * state starts fresh each time and the rules and post queries run only then.
 */
export default function ReportModal({ account, status, onClose }: Props) {
  const id = useId();
  const { client } = useAuth();
  const remoteDomain = domainOf(account.acct);

  const [category, setCategory] = useState<mastodon.v1.ReportCategory>('other');
  const [ruleIds, setRuleIds] = useState<ReadonlySet<string>>(new Set());
  const [statusIds, setStatusIds] = useState<ReadonlySet<string>>(
    () => new Set(status ? [status.id] : []),
  );
  const [comment, setComment] = useState('');
  const [forward, setForward] = useState(true);

  const rules = useQuery<mastodon.v1.Rule[]>({
    queryKey: qk.instanceRules(),
    queryFn: async () => (await requireClient(client).v2.instance.fetch()).rules ?? [],
    enabled: !!client && category === 'violation',
    staleTime: 60 * 60_000,
  });

  const recent = useQuery<mastodon.v1.Status[]>({
    queryKey: qk.reportRecentPosts(account.id),
    queryFn: async () =>
      await requireClient(client)
        .v1.accounts.$select(account.id)
        .statuses.list({ limit: RECENT_POSTS, excludeReblogs: true }),
    enabled: !!client,
    staleTime: 60_000,
  });

  const posts = [
    ...(status ? [status] : []),
    ...(recent.data ?? []).filter((p) => p.id !== status?.id),
  ];
  const ruleList = rules.data ?? [];
  // A rule violation names the rules broken; without any listed the server decides.
  const needsRule = category === 'violation' && ruleList.length > 0 && ruleIds.size === 0;

  const send = useMutation({
    mutationFn: () =>
      requireClient(client).v1.reports.create({
        accountId: account.id,
        category,
        ruleIds: category === 'violation' ? [...ruleIds] : undefined,
        statusIds: [...statusIds],
        comment: comment.trim() || undefined,
        forward: remoteDomain ? forward : undefined,
      }),
    onSuccess: () => {
      pushToast({
        kind: 'success',
        title: 'Report sent',
        subtitle: `Reported @${account.acct} to the moderators.`,
      });
      onClose();
    },
  });

  const toggle = (
    set: ReadonlySet<string>,
    setter: (next: ReadonlySet<string>) => void,
    key: string,
    on: boolean,
  ) => {
    const next = new Set(set);
    if (on) next.add(key);
    else next.delete(key);
    setter(next);
  };

  // Portal to <body>: Carbon's modal renders inline and a thread's containers clip it.
  return createPortal(
    <Modal
      open
      size="md"
      modalHeading={`Report @${account.acct}`}
      primaryButtonText={send.isPending ? 'Sending…' : 'Send report'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={send.isPending || needsRule}
      onRequestSubmit={() => send.mutate()}
      onRequestClose={onClose}
    >
      <div className={styles.fields}>
        <RadioButtonGroup
          legendText="Reason"
          name={`${id}-category`}
          orientation="vertical"
          valueSelected={category}
          onChange={(value) => setCategory(value as mastodon.v1.ReportCategory)}
        >
          {CATEGORIES.map((c) => (
            <RadioButton key={c.value} id={`${id}-cat-${c.value}`} value={c.value} labelText={c.label} />
          ))}
        </RadioButtonGroup>

        {category === 'violation' && (
          <>
            {rules.isLoading && <p className={styles.note}>Loading server rules…</p>}
            {rules.error != null && (
              <p role="alert" className={styles.note}>
                Could not load the server rules: {errorMessage(rules.error)}
              </p>
            )}
            {ruleList.length > 0 && (
              <CheckboxGroup legendText="Rules broken">
                {ruleList.map((rule) => (
                  <Checkbox
                    key={rule.id}
                    id={`${id}-rule-${rule.id}`}
                    labelText={rule.text}
                    checked={ruleIds.has(rule.id)}
                    onChange={(_, { checked }) => toggle(ruleIds, setRuleIds, rule.id, checked)}
                  />
                ))}
              </CheckboxGroup>
            )}
          </>
        )}

        {posts.length > 0 && (
          <CheckboxGroup legendText="Posts to include">
            {posts.map((post) => (
              <Checkbox
                key={post.id}
                id={`${id}-post-${post.id}`}
                labelText={previewText(post, PREVIEW_CHARS) || 'Post without text'}
                checked={statusIds.has(post.id)}
                onChange={(_, { checked }) => toggle(statusIds, setStatusIds, post.id, checked)}
              />
            ))}
          </CheckboxGroup>
        )}

        <TextArea
          id={`${id}-comment`}
          labelText="Comment"
          helperText="Optional. Moderators see this with the report."
          rows={3}
          maxCount={COMMENT_MAX}
          enableCounter
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, COMMENT_MAX))}
        />

        {remoteDomain && (
          <Checkbox
            id={`${id}-forward`}
            labelText={`Also send the report to ${remoteDomain}`}
            checked={forward}
            onChange={(_, { checked }) => setForward(checked)}
          />
        )}

        {send.error != null && (
          <InlineNotification
            kind="error"
            title="Could not send the report"
            subtitle={errorMessage(send.error)}
            lowContrast
            hideCloseButton
          />
        )}
      </div>
    </Modal>,
    document.body,
  );
}

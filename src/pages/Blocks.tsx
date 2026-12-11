import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, ContainedListItem, Tab, TabList, TabPanel, TabPanels, Tabs } from '@carbon/react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { useAccountRelationshipActions, useBlocks, useDomainBlocks } from '../hooks/api';
import AvatarChip from '../components/AvatarChip';
import EmojiText from '../components/EmojiText';
import PageHeading from '../components/PageHeading';
import PaginatedList from '../components/PaginatedList';
import RowList from '../components/RowList';
import { errorMessage } from '../utils/apiErrors';
import { requireClient } from '../utils/client';
import { displayNameOf } from '../utils/status';
import { pushToast } from '../utils/toast';
import { qk } from '../hooks/api/queryKeys';
import styles from './Blocks.module.css';

function BlockedRow({ account }: { account: mastodon.v1.Account }) {
  const { unblock, isPending } = useAccountRelationshipActions(account, {
    onError: (message) =>
      pushToast({ kind: 'error', title: `Failed to unblock @${account.acct}`, subtitle: message }),
  });

  return (
    <ContainedListItem
      action={
        <Button
          kind="tertiary"
          size="sm"
          disabled={isPending}
          aria-label={`Unblock @${account.acct}`}
          onClick={unblock}
        >
          Unblock
        </Button>
      }
    >
      <Link to={`/@${encodeURIComponent(account.acct)}`} className={styles.who}>
        <AvatarChip account={account} size="md" />
        <span className={styles.names}>
          <span className={styles.displayName}>
            <EmojiText text={displayNameOf(account)} emojis={account.emojis} />
          </span>
          <span className={styles.handle}>@{account.acct}</span>
        </span>
      </Link>
    </ContainedListItem>
  );
}

function BlockedAccounts() {
  const { items, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useBlocks();
  return (
    <PaginatedList
      items={items}
      isLoading={isLoading}
      error={error}
      errorTitle="Failed to load blocked accounts"
      emptyMessage="You have not blocked anyone."
      emptyClassName={styles.empty}
      skeletonRows={4}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
    >
      <RowList items={items} renderItem={(account) => <BlockedRow key={account.id} account={account} />} />
    </PaginatedList>
  );
}

function BlockedDomainRow({ domain }: { domain: string }) {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const unblock = useMutation({
    mutationFn: () => requireClient(client).v1.domainBlocks.remove({ domain }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.domainBlocks() });
      // Each account's `domainBlocking` flag lives in its cached relationship.
      queryClient.invalidateQueries({ queryKey: qk.relationshipAll() });
    },
    onError: (err) =>
      pushToast({
        kind: 'error',
        title: `Failed to unblock ${domain}`,
        subtitle: errorMessage(err),
      }),
  });

  return (
    <ContainedListItem
      action={
        <Button
          kind="tertiary"
          size="sm"
          disabled={unblock.isPending}
          aria-label={`Unblock ${domain}`}
          onClick={() => unblock.mutate()}
        >
          Unblock
        </Button>
      }
    >
      <span className={styles.domain}>{domain}</span>
    </ContainedListItem>
  );
}

function BlockedDomains() {
  const { items, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useDomainBlocks();
  return (
    <PaginatedList
      items={items}
      isLoading={isLoading}
      error={error}
      errorTitle="Failed to load blocked domains"
      emptyMessage="You have not blocked any domains."
      emptyClassName={styles.empty}
      skeletonRows={4}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      fetchNextPage={fetchNextPage}
    >
      <RowList items={items} renderItem={(domain) => <BlockedDomainRow key={domain} domain={domain} />} />
    </PaginatedList>
  );
}

const TABS = ['Accounts', 'Domains'] as const;

export default function Blocks() {
  const { credentials } = useAuth();
  const [tab, setTab] = useState(0);

  if (!credentials) {
    return (
      <div className={styles.page}>
        <PageHeading>Blocked accounts and domains</PageHeading>
        <p className={styles.empty}>Sign in to manage blocks.</p>
      </div>
    );
  }

  // Only the active panel mounts, so the domain list is fetched on demand.
  return (
    <div className={styles.page}>
      <PageHeading>Blocked accounts and domains</PageHeading>
      <Tabs selectedIndex={tab} onChange={({ selectedIndex }) => setTab(selectedIndex)}>
        <TabList aria-label="Block lists">
          {TABS.map((label) => (
            <Tab key={label}>{label}</Tab>
          ))}
        </TabList>
        <TabPanels>
          <TabPanel className={styles.panel}>{tab === 0 && <BlockedAccounts />}</TabPanel>
          <TabPanel className={styles.panel}>{tab === 1 && <BlockedDomains />}</TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}

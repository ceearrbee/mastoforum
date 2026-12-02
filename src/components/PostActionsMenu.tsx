import { OverflowMenu, OverflowMenuItem } from '@carbon/react';
import type { mastodon } from 'masto';
import PostAccountMenu from './PostAccountMenu';

interface Props {
  /** The status as shown (a boost's original). */
  post: mastodon.v1.Status;
  isOwn: boolean;
  readOnly: boolean;
  onEditClick?: (post: mastodon.v1.Status) => void;
  onDeleteClick?: (post: mastodon.v1.Status) => void;
}

/** The card's overflow menu: Edit and Delete on your own posts, the account menu on others'. */
export default function PostActionsMenu({ post, isOwn, readOnly, onEditClick, onDeleteClick }: Props) {
  if (isOwn) {
    if (!onEditClick && !onDeleteClick) return null;
    return (
      <OverflowMenu size="sm" iconDescription="Post actions" flipped>
        {onEditClick && <OverflowMenuItem itemText="Edit" onClick={() => onEditClick(post)} />}
        {onDeleteClick && (
          <OverflowMenuItem
            itemText="Delete"
            isDelete
            hasDivider={!!onEditClick}
            onClick={() => onDeleteClick(post)}
          />
        )}
      </OverflowMenu>
    );
  }
  return readOnly ? null : <PostAccountMenu account={post.account} post={post} />;
}

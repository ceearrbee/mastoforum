import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, TextInput } from '@carbon/react';
import type { mastodon } from 'masto';
import { useFollowedTags } from '../utils/queries';
import { recordBoardVisit } from '../utils/boardVisits';
import { pushToast } from '../utils/toast';
import ConfirmModal from './ConfirmModal';
import ReplyEditor from './ReplyEditor';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Fixed board (from a board page). Without it the modal asks for one. */
  tag?: string;
  /** Pre-filled board for the picker, such as the board being viewed. */
  suggestedTag?: string;
  /** Post to quote: the form then creates a quote post (Mastodon 4.5+). */
  quote?: mastodon.v1.Status;
}

const cleanTag = (value: string) => value.trim().replace(/^#/, '');
/** Mastodon hashtags are letters, digits and underscores. */
const isValidTag = (value: string) => /^[\p{L}\p{N}_]+$/u.test(value);

/** New-topic form in a modal: the reply form's media, drafts and polls, posted as a root status. */
export default function NewTopicModal({ open, onClose, tag, suggestedTag, quote }: Props) {
  const navigate = useNavigate();
  const listId = useId();
  const { data: followedTags = [] } = useFollowedTags();
  const [typed, setTyped] = useState(suggestedTag ?? '');
  // The editor (and its per-board draft) follows the board only once the field is left.
  const [chosen, setChosen] = useState(cleanTag(suggestedTag ?? ''));
  const board = tag ?? (isValidTag(chosen) ? chosen : '');
  const typedInvalid = !tag && cleanTag(typed) !== '' && !isValidTag(cleanTag(typed));
  const choose = (value: string) => setChosen(cleanTag(value));

  // Text survives as a draft; attachments and polls do not, so closing over them asks first.
  const [hasMedia, setHasMedia] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const requestClose = () => {
    // Clicks inside the confirm dialog bubble here through the React tree.
    if (confirmDiscard) return;
    if (hasMedia) setConfirmDiscard(true);
    else onClose();
  };

  const onPosted = (status: mastodon.v1.Status | null) => {
    // Your own topic is not news on the Home board index.
    recordBoardVisit(board);
    onClose();
    if (!status) {
      pushToast({ kind: 'success', title: 'Topic scheduled' });
      return;
    }
    if (status.quote?.state === 'pending') {
      pushToast({
        kind: 'info',
        title: 'Quote sent for approval',
        subtitle: 'It shows as a quote once the author of the quoted post approves.',
      });
    }
    navigate(`/thread/${encodeURIComponent(status.id)}`, { state: { fromBoard: board } });
  };

  return (
    <Modal
      open={open}
      passiveModal
      onRequestClose={requestClose}
      modalHeading={
        quote
          ? board ? `Quote post in #${board}` : 'Quote post'
          : board ? `New topic in #${board}` : 'New topic'
      }
      size="lg"
    >
      {!tag && (
        <>
          <TextInput
            id={`${listId}-board`}
            labelText="Board (hashtag)"
            placeholder="e.g. dnd"
            value={typed}
            list={`${listId}-boards`}
            invalid={typedInvalid}
            invalidText="Use letters, digits and underscores only."
            // Changing board remounts the editor, which would drop attachments and the poll.
            readOnly={hasMedia}
            helperText={hasMedia ? 'Remove attachments and the poll to change board.' : undefined}
            onChange={(e) => {
              setTyped(e.target.value);
              // A pick from the followed-boards list opens the editor at once.
              const picked = cleanTag(e.target.value).toLowerCase();
              if (followedTags.some((t) => t.name.toLowerCase() === picked)) choose(e.target.value);
            }}
            onBlur={() => choose(typed)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                choose(typed);
              }
            }}
          />
          <datalist id={`${listId}-boards`}>
            {followedTags.map((t) => (
              <option key={t.name} value={t.name} />
            ))}
          </datalist>
        </>
      )}
      {open && board && (
        <ReplyEditor
          key={`${board.toLowerCase()}:${quote?.id ?? ''}`}
          kind="new-topic"
          tag={board}
          quoted={quote}
          onPosted={onPosted}
          onCancel={requestClose}
          onMediaChange={setHasMedia}
        />
      )}
      <ConfirmModal
        open={confirmDiscard}
        heading="Discard attachments and poll?"
        primaryText="Discard"
        danger
        onConfirm={onClose}
        onClose={() => setConfirmDiscard(false)}
      >
        Attachments and the poll are not saved with your draft. Your text is kept.
      </ConfirmModal>
    </Modal>
  );
}

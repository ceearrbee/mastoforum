import { Button } from '@carbon/react';
import { Pin, PinFilled } from '@carbon/icons-react';
import { FEATURED_TAGS_LIMIT } from '../config';
import { useBoardPin } from '../hooks/api/useBoardPin';
import { errorMessage } from '../utils/apiErrors';
import { pushToast } from '../utils/toast';

/** Pins a board to the left rail by featuring its tag on the user's profile. */
export default function PinBoardButton({ tag }: { tag: string }) {
  const pin = useBoardPin(tag, {
    onError: (err) =>
      pushToast({
        kind: 'error',
        title: "Couldn't update pinned board",
        subtitle: errorMessage(err, 'Please try again.'),
      }),
  });
  if (!pin.available) return null;

  return (
    <Button
      kind="tertiary"
      size="md"
      renderIcon={pin.pinned ? PinFilled : Pin}
      aria-pressed={pin.pinned}
      disabled={pin.isPending || pin.atLimit}
      onClick={pin.toggle}
      title={
        pin.atLimit
          ? `Your server allows ${FEATURED_TAGS_LIMIT} pinned boards. Unpin one to pin this.`
          : 'Pinned boards appear first in the left rail. Pinning also features the tag on your public profile.'
      }
    >
      {pin.pinned ? 'Unpin board' : 'Pin board'}
    </Button>
  );
}

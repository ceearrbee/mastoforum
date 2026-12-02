import { Button } from '@carbon/react';
import { Quotes } from '@carbon/icons-react';
import VisuallyHidden from './VisuallyHidden';
import type { QuoteAvailability } from '../utils/quotes';

interface Props {
  availability: Exclude<QuoteAvailability, { kind: 'unsupported' }>;
  onClick: () => void;
}

/** Quote action: disabled with a reason when the author refuses quotes, annotated when they review them. */
export default function QuoteButton({ availability, onClick }: Props) {
  const hint = 'reason' in availability ? availability.reason : availability.note;
  return (
    <Button
      kind="ghost"
      size="sm"
      renderIcon={Quotes}
      disabled={availability.kind === 'denied'}
      title={hint}
      onClick={onClick}
    >
      Quote
      {availability.kind !== 'allowed' && hint && <VisuallyHidden>({hint})</VisuallyHidden>}
    </Button>
  );
}

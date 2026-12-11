import { useMemo } from 'react';
import { ComboBox } from '@carbon/react';
import { languageOptions } from '../utils/language';

interface Props {
  id: string;
  /** A language code, or '' to let the server detect it. */
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

interface LanguageItem {
  code: string;
  name: string;
}

const AUTO_DETECT: LanguageItem = { code: '', name: 'Auto-detect' };

/** Language picker with typeahead filtering for the composers. */
export default function LanguageSelect({ id, value, onChange, disabled }: Props) {
  const items = useMemo<LanguageItem[]>(
    () => [AUTO_DETECT, ...languageOptions(value || undefined)],
    [value],
  );
  const selected = items.find((item) => item.code === value) ?? null;
  // Carbon's ComboBox filters the menu by whatever is in the input, including
  // the selected item's own name on open. Treat the selected name as "no
  // query" so the full list is browsable until the author actually types.
  const selectedName = selected?.name.toLowerCase();

  return (
    <ComboBox
      id={id}
      size="sm"
      items={items}
      itemToString={(item) => item?.name ?? ''}
      selectedItem={selected}
      titleText="Language"
      disabled={disabled}
      shouldFilterItem={({ item, inputValue }) => {
        const query = (inputValue ?? '').trim().toLowerCase();
        if (!query || query === selectedName) return true;
        return item.name.toLowerCase().includes(query);
      }}
      onChange={({ selectedItem }) => onChange(selectedItem?.code ?? '')}
    />
  );
}

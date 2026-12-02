import { Select, SelectItem } from '@carbon/react';
import { languageOptions } from '../utils/language';

interface Props {
  id: string;
  /** A language code, or '' to let the server detect it. */
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

/** Compact language picker for the composers. */
export default function LanguageSelect({ id, value, onChange, disabled }: Props) {
  return (
    <Select
      id={id}
      size="sm"
      labelText="Language"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
    >
      <SelectItem value="" text="Auto-detect" />
      {languageOptions(value || undefined).map(({ code, name }) => (
        <SelectItem key={code} value={code} text={name} />
      ))}
    </Select>
  );
}

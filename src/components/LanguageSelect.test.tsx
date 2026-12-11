import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LanguageSelect from './LanguageSelect';

afterEach(cleanup);

function renderSelect(props: Partial<Parameters<typeof LanguageSelect>[0]> = {}) {
  const onChange = vi.fn();
  const view = render(
    <LanguageSelect id="lang" value="" onChange={onChange} {...props} />,
  );
  return { onChange, ...view };
}

/** Opens the ComboBox menu and returns the visible option names. */
async function openOptions(query = '') {
  const input = screen.getByRole('combobox', { name: 'Language' });
  fireEvent.click(screen.getByRole('button', { name: /open/i }));
  if (query) fireEvent.change(input, { target: { value: query } });
  await screen.findByRole('listbox');
  const readOptions = () =>
    [...screen.getByRole('listbox').querySelectorAll('li')].map((li) => li.textContent ?? '');
  if (query) {
    // The filter re-renders the menu asynchronously; wait until every
    // remaining option matches the query.
    await waitFor(() => {
      const names = readOptions();
      expect(names.every((n) => n.toLowerCase().includes(query.toLowerCase()))).toBe(true);
    });
  }
  return {
    input,
    options: readOptions(),
  };
}

describe('LanguageSelect', () => {
  it('offers Auto-detect plus the language list', async () => {
    renderSelect();
    const { options } = await openOptions();
    expect(options[0]).toBe('Auto-detect');
    expect(options.length).toBeGreaterThan(20);
    expect(options).toContain('English');
  });

  it('filters the options as you type and selects the language', async () => {
    const { onChange } = renderSelect();
    const { input, options } = await openOptions('span');
    expect(options).toEqual(['Spanish']);

    fireEvent.click(screen.getByRole('option', { name: 'Spanish' }));
    expect(onChange).toHaveBeenCalledWith('es');
    expect(input).toHaveValue('Spanish');
  });

  it('shows the current language as the selection', async () => {
    renderSelect({ value: 'de' });
    const input = screen.getByRole('combobox', { name: 'Language' });
    expect(input).toHaveValue('German');
  });

  it('can switch back to Auto-detect', async () => {
    const { onChange } = renderSelect({ value: 'de' });
    await openOptions();
    fireEvent.click(screen.getByRole('option', { name: 'Auto-detect' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('stays disabled while the composer is saving', async () => {
    renderSelect({ disabled: true });
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeDisabled();
  });
});

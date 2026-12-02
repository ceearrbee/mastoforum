// The header search is a combobox: role="combobox" on the input drives a
// listbox of tag suggestions, wrapped in a role="search" landmark.
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from '@carbon/react';
import { buildSearchPath, defaultTypeForQuery, tagQueryFromInput } from '../utils/search';
import { useTagSearch } from '../hooks/api';
import { useDebounce } from '../hooks/useDebounce';
import SuggestPopover from './SuggestPopover';
import TagPicker, { type TagSuggestion } from './TagPicker';
import styles from './Header.module.css';

export default function HeaderSearch() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [suggestSelected, setSuggestSelected] = useState(0);
  const [suggestDismissed, setSuggestDismissed] = useState(false);

  // Live hashtag suggestions while the user types a single `#tag` token. The
  // debounced query feeds a cached query hook — no hand-rolled timer/fetch here.
  const tagQuery = tagQueryFromInput(searchValue) ?? '';
  const debouncedTagQuery = useDebounce(tagQuery, 200);
  const { data: hashtags } = useTagSearch(debouncedTagQuery);
  const tagSuggestions = useMemo<TagSuggestion[]>(
    () => (hashtags ?? []).map((h) => ({ name: h.name, following: false })),
    [hashtags],
  );

  // Reset the highlighted option whenever the suggestion query changes.
  const [seenQuery, setSeenQuery] = useState(debouncedTagQuery);
  if (seenQuery !== debouncedTagQuery) {
    setSeenQuery(debouncedTagQuery);
    setSuggestSelected(0);
  }

  const showSuggestions = !suggestDismissed && !!tagQuery && tagSuggestions.length > 0;

  // ARIA combobox wiring for the tag-suggestion dropdown.
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-opt-${index}`;
  const activeOptionId = showSuggestions ? optionId(suggestSelected) : undefined;

  const goToTag = (name: string) => {
    setSearchValue('');
    setSuggestDismissed(true);
    navigate(`/board/${encodeURIComponent(name)}`);
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    // Enter while a tag suggestion is highlighted jumps straight to that board.
    if (showSuggestions && tagSuggestions[suggestSelected]) {
      goToTag(tagSuggestions[suggestSelected].name);
      return;
    }
    const value = searchValue.trim();
    if (!value) return;
    setSearchValue('');
    setSuggestDismissed(true);
    if (value.startsWith('@')) {
      navigate(`/@${encodeURIComponent(value.slice(1))}`);
    } else if (value.startsWith('#')) {
      navigate(`/board/${encodeURIComponent(value.slice(1))}`);
    } else {
      navigate(buildSearchPath(value, defaultTypeForQuery(value)));
    }
  };

  const onSearchKeyDown = (e: React.KeyboardEvent) => {
    if (!showSuggestions) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestSelected((s) => (s + 1) % tagSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestSelected((s) => (s - 1 + tagSuggestions.length) % tagSuggestions.length);
    } else if (e.key === 'Escape') {
      setSuggestDismissed(true);
    }
  };

  return (
    <search className={styles.search}>
      <form onSubmit={submitSearch}>
        {/* Carbon's <Search> renders the focusable <input>. */}
        {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
        <Search
          id="header-search"
          labelText="Search people, posts and tags"
          placeholder="Search people, posts, #tags…"
          size="md"
          value={searchValue}
          onChange={(e) => {
            setSearchValue(e.target.value);
            setSuggestDismissed(false);
          }}
          onClear={() => {
            setSearchValue('');
            setSuggestDismissed(true);
          }}
          onKeyDown={onSearchKeyDown}
          onBlur={() => setSuggestDismissed(true)}
          autoComplete="off"
          // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
          role="combobox"
          aria-expanded={showSuggestions}
          aria-controls={showSuggestions ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
        />
        {showSuggestions && (
          <SuggestPopover anchored>
            <TagPicker
              tags={tagSuggestions}
              selected={suggestSelected}
              onPick={(i) => goToTag(tagSuggestions[i].name)}
              listboxId={listboxId}
              optionId={optionId}
            />
          </SuggestPopover>
        )}
      </form>
    </search>
  );
}

import { type RefObject, useMemo } from 'react';
import {
  Button,
  InlineNotification,
  RadioButtonGroup,
  RadioTile,
  Select,
  SelectItem,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  TextArea,
  Toggle,
} from '@carbon/react';
// Not exported from the package index.
import { SidePanel } from '@carbon/react/es/components/SidePanel/SidePanel';
import { useSidePanelClose } from '../utils/sidePanelStack';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { sanitizeCustomCss } from '../utils/customCss';
import FiltersPanel from './FiltersPanel';
import type {
  DensityType,
  LandingPage,
  ReadingWidth,
  ThemeType,
  ThreadView,
  VisibilityType,
} from '../context/SettingsContext';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  /** Element to hand focus back to when the panel closes. */
  launcherRef?: RefObject<HTMLElement | null>;
}

// Each swatch previews the theme's background; 'auto' splits light and dark
// to follow the OS.
const themeTiles: { value: ThemeType; label: string; swatch: string }[] = [
  {
    value: 'auto',
    label: 'System default',
    swatch: 'linear-gradient(90deg, #ffffff 50%, #262626 50%)',
  },
  { value: 'light', label: 'Light', swatch: '#ffffff' },
  { value: 'dark', label: 'Dark', swatch: '#262626' },
  { value: 'hc-light', label: 'High contrast (light)', swatch: '#ffffff' },
  { value: 'hc-dark', label: 'High contrast (dark)', swatch: '#161616' },
];

export default function SettingsModal({ open, onClose, launcherRef }: SettingsModalProps) {
  const handleRequestClose = useSidePanelClose(open, onClose);

  const { settings, updateSettings } = useSettings();
  const { credentials } = useAuth();

  const cssWarning = useMemo(
    () => sanitizeCustomCss(settings.customCss).warning,
    [settings.customCss],
  );

  const tabs = (
    <Tabs>
        <TabList aria-label="Settings sections">
          <Tab>General</Tab>
          {credentials && <Tab>Filters</Tab>}
        </TabList>
        <TabPanels>
          <TabPanel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingTop: '1rem' }}>
        {/* RadioButtonGroup auto-wires only RadioButton children, so each RadioTile
            gets checked and onChange explicitly. The shared `name` makes one native radio group. */}
        <RadioButtonGroup name="theme" legendText="Theme" orientation="vertical">
          {themeTiles.map(({ value, label, swatch }) => (
            <RadioTile
              key={value}
              id={`theme-tile-${value}`}
              value={value}
              name="theme"
              checked={settings.theme === value}
              onChange={(v) => updateSettings({ theme: v as ThemeType })}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span
                  aria-hidden
                  style={{
                    display: 'inline-block',
                    width: '1.5rem',
                    height: '1.5rem',
                    background: swatch,
                    border: '1px solid var(--cds-border-strong, #8d8d8d)',
                    borderRadius: '2px',
                    flexShrink: 0,
                  }}
                />
                <span>{label}</span>
              </span>
            </RadioTile>
          ))}
        </RadioButtonGroup>

        <Select
          id="density-select"
          labelText="Layout density"
          value={settings.density}
          onChange={(e) => updateSettings({ density: e.target.value as DensityType })}
        >
          <SelectItem value="cozy" text="Cozy (spacious)" />
          <SelectItem value="compact" text="Compact (dense)" />
        </Select>

        <Select
          id="thread-view-select"
          labelText="Default thread view"
          helperText="Flat reads top-to-bottom with quote context; tree indents replies under their parent."
          value={settings.threadView}
          onChange={(e) => updateSettings({ threadView: e.target.value as ThreadView })}
        >
          <SelectItem value="flat" text="Flat chronological" />
          <SelectItem value="tree" text="Indented tree" />
        </Select>

        <Select
          id="landing-page-select"
          labelText="Landing page"
          value={settings.landingPage}
          onChange={(e) => updateSettings({ landingPage: e.target.value as LandingPage })}
        >
          <SelectItem value="home" text="Home" />
          <SelectItem value="feed" text="Feed" />
        </Select>

        <Select
          id="reading-width-select"
          labelText="Reading width"
          value={settings.readingWidth}
          onChange={(e) => updateSettings({ readingWidth: e.target.value as ReadingWidth })}
        >
          <SelectItem value="narrow" text="Narrow (~780 px, easier to read)" />
          <SelectItem value="wide" text="Wide (uses full screen)" />
        </Select>

        <Select
          id="visibility-select"
          labelText="Default post visibility"
          value={settings.defaultVisibility}
          onChange={(e) =>
            updateSettings({ defaultVisibility: e.target.value as VisibilityType | 'server' })
          }
        >
          <SelectItem value="server" text="Same as my server setting" />
          <SelectItem value="public" text="Public" />
          <SelectItem value="unlisted" text="Unlisted" />
          <SelectItem value="private" text="Followers only" />
          <SelectItem value="direct" text="Direct message" />
        </Select>

        <Toggle
          id="advanced-visibilities"
          labelText="Advanced post visibilities"
          labelA="Off"
          labelB="On"
          toggled={settings.showAdvancedVisibilities}
          onToggle={(checked) => updateSettings({ showAdvancedVisibilities: checked })}
        />

        <Toggle
          id="keep-nav-open"
          labelText="Keep navigation menu open"
          labelA="Off"
          labelB="On"
          toggled={settings.keepNavOpen}
          onToggle={(checked) => updateSettings({ keepNavOpen: checked })}
        />

        <div>
          <Toggle
            id="require-alt-text"
            labelText="Require alt text before posting"
            labelA="Off"
            labelB="On"
            toggled={settings.requireAltText}
            onToggle={(checked) => updateSettings({ requireAltText: checked })}
          />
          <p className="cds--form__helper-text">
            Blocks a reply that attaches media without a description, and jumps to the empty
            alt text field.
          </p>
        </div>

        <div>
          <Toggle
            id="tabletop-tools"
            labelText="Tabletop tools"
            labelA="Off"
            labelB="On"
            toggled={settings.tabletopTools}
            onToggle={(checked) => updateSettings({ tabletopTools: checked })}
          />
          <p className="cds--form__helper-text">
            Adds dice, in-character speech, OOC and character-sheet tools to the composer, and
            styles those blocks in posts. Everything is posted as plain text, so other clients
            still read it.
          </p>
        </div>

        <TextArea
          id="custom-css"
          labelText="Custom CSS"
          helperText="Inject your own CSS to locally skin the forum. Rules are scoped to the app; @import and remote url() values are removed."
          placeholder="body { font-family: monospace; }"
          value={settings.customCss}
          onChange={(e) => updateSettings({ customCss: e.target.value })}
          rows={4}
        />
        {cssWarning && (
          <InlineNotification
            kind="warning"
            title="Custom CSS adjusted"
            subtitle={cssWarning}
            lowContrast
            hideCloseButton
          />
        )}
        {settings.customCss && (
          <Button
            kind="ghost"
            size="sm"
            onClick={() => updateSettings({ customCss: '' })}
          >
            Clear custom CSS
          </Button>
        )}
            </div>
          </TabPanel>
          {credentials && (
            <TabPanel>
              <div style={{ paddingTop: '1rem' }}>
                <FiltersPanel />
              </div>
            </TabPanel>
          )}
        </TabPanels>
    </Tabs>
  );

  return (
    <SidePanel
      open={open}
      onRequestClose={handleRequestClose}
      title="Preferences"
      placement="right"
      size="md"
      animateTitle={false}
      // Carbon's prop type has a non-null current (pre-React-19 RefObject); ours allows null.
      launcherButtonRef={launcherRef as RefObject<HTMLElement>}
      selectorPrimaryFocus='.cds--side-panel__actions-container .cds--btn--primary:not([disabled])'
      actions={[{ kind: 'primary', label: 'Done', onClick: onClose }]}
    >
      {tabs}
    </SidePanel>
  );
}

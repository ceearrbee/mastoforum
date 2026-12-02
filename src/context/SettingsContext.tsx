/* eslint-disable react-refresh/only-export-components */
import type { FeedSource } from '../hooks/api/useFeedTimeline';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { safeSetItem, STORAGE_KEYS } from '../utils/storage';

export type ThemeType = 'auto' | 'light' | 'dark' | 'hc-light' | 'hc-dark';
export type VisibilityType = 'public' | 'unlisted' | 'private' | 'direct';
export type DensityType = 'cozy' | 'compact';
export type ThreadView = 'flat' | 'tree';
export type ReadingWidth = 'narrow' | 'wide';
export type LandingPage = 'home' | 'feed';
export type FeedDetail = 'titles' | 'expanded' | 'full';
export type { FeedSource };

export interface Settings {
  theme: ThemeType;
  /** 'server' follows the account's posting:default:visibility preference. */
  defaultVisibility: VisibilityType | 'server';
  density: DensityType;
  threadView: ThreadView;
  readingWidth: ReadingWidth;
  showAdvancedVisibilities: boolean;
  keepNavOpen: boolean;
  landingPage: LandingPage;
  feedSource: FeedSource;
  feedDetail: FeedDetail;
  feedShowMedia: boolean;
  tabletopTools: boolean;
  requireAltText: boolean;
  customCss: string;
}

interface SettingsContextType {
  settings: Settings;
  updateSettings: (newSettings: Partial<Settings>) => void;
}

const defaultSettings: Settings = {
  theme: 'auto',
  defaultVisibility: 'server',
  density: 'cozy',
  threadView: 'flat',
  readingWidth: 'narrow',
  showAdvancedVisibilities: false,
  keepNavOpen: false,
  landingPage: 'home',
  feedSource: 'home',
  feedDetail: 'titles',
  feedShowMedia: true,
  tabletopTools: false,
  requireAltText: false,
  customCss: '',
};

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.settings);
      if (!saved) return defaultSettings;
      const parsed = JSON.parse(saved) as Partial<Settings> & { feedExpanded?: boolean };
      const merged: Settings = { ...defaultSettings, ...parsed };
      if (
        parsed.feedDetail !== 'titles' &&
        parsed.feedDetail !== 'expanded' &&
        parsed.feedDetail !== 'full'
      ) {
        merged.feedDetail = parsed.feedExpanded ? 'full' : defaultSettings.feedDetail;
      }
      if (typeof parsed.feedShowMedia !== 'boolean') {
        merged.feedShowMedia = defaultSettings.feedShowMedia;
      }
      if (typeof parsed.requireAltText !== 'boolean') {
        merged.requireAltText = defaultSettings.requireAltText;
      }
      delete (merged as { feedExpanded?: boolean }).feedExpanded;
      return merged;
    } catch {
      return defaultSettings;
    }
  });

  useEffect(() => {
    safeSetItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }, [settings]);

  const updateSettings = useCallback((newSettings: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
  }, []);

  const value = useMemo(() => ({ settings, updateSettings }), [settings, updateSettings]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within SettingsProvider');
  return context;
}

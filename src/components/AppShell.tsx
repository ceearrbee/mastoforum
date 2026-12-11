import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Content,
  Header as CarbonHeader,
  HeaderName,
  HeaderMenuButton,
  HeaderGlobalBar,
  SideNav,
  SkipToContent,
} from '@carbon/react';
import BackToTop from './BackToTop';
import ErrorBoundary from './ErrorBoundary';
import Footer from './Footer';
import GuestBanner from './GuestBanner';
import Header from './Header';
import LeftRail from './LeftRail';
import RateLimitToast from './RateLimitToast';
import Toaster from './Toaster';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { APP_CONFIG, RAIL_BREAKPOINT } from '../config';
import styles from './AppShell.module.css';

const NAV_LABEL = 'Primary navigation';
const desktopQuery = `(min-width: ${RAIL_BREAKPOINT}px)`;
const isDesktopViewport = () => window.matchMedia(desktopQuery).matches;

// Build-time flag for the Carbon UIShell variant. In dev builds ?uishell also
// enables it, so the e2e matrix can run it without a second server.
const USE_UI_SHELL =
  import.meta.env.VITE_CARBON_UISHELL === '1' ||
  (import.meta.env.DEV && new URLSearchParams(window.location.search).has('uishell'));

export default function AppShell() {
  const { credentials } = useAuth();
  const { settings } = useSettings();
  const [navOpen, setNavOpen] = useState(() => isDesktopViewport() || settings.keepNavOpen);
  const location = useLocation();
  const [navPath, setNavPath] = useState(location.pathname);

  // Switching the "keep navigation open" preference on should reveal the nav
  // immediately.
  const [navPinned, setNavPinned] = useState(settings.keepNavOpen);
  if (navPinned !== settings.keepNavOpen) {
    setNavPinned(settings.keepNavOpen);
    if (settings.keepNavOpen) setNavOpen(true);
  }

  // Close the mobile drawer when the route changes, adjusting state during
  // render rather than in an effect.
  if (navPath !== location.pathname) {
    setNavPath(location.pathname);
    if (!isDesktopViewport() && !settings.keepNavOpen) setNavOpen(false);
  }

  const closeNav = useCallback(() => setNavOpen(false), []);
  // Closing the drawer by keyboard or overlay returns focus to its toggle:
  // Carbon's HeaderMenuButton in UIShell, the aria-controls button otherwise.
  const focusNavToggle = useCallback(() => {
    document
      .querySelector<HTMLElement>(
        USE_UI_SHELL ? '.cds--header__menu-toggle' : '[aria-controls="primary-nav"]',
      )
      ?.focus();
  }, []);
  const toggleNav = useCallback(() => setNavOpen((v) => !v), []);
  // One breakpoint listener for UIShell. It re-renders on every crossing, even
  // when navOpen keeps its value, so isFixedNav and overlay mode recompute, and
  // it resets navOpen for the new viewport. The classic layout is CSS only.
  const subscribeDesktop = useCallback(
    (onStoreChange: () => void) => {
      if (!USE_UI_SHELL) return () => {};
      const mq = window.matchMedia(desktopQuery);
      const onChange = (e: MediaQueryListEvent) => {
        setNavOpen(e.matches || settings.keepNavOpen);
        onStoreChange();
      };
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [settings.keepNavOpen],
  );
  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
  const railRef = useRef<HTMLElement>(null);
  const wasOpenRef = useRef(navOpen);

  // Overlay-drawer behaviour only (not desktop, not pinned): focus moves into the
  // drawer on open, and Escape closes it and hands focus back to the toggle.
  const overlayDrawer = !isDesktop && !settings.keepNavOpen;
  // A rail link closes only the overlay drawer; closing the persistent rail
  // would inert it and drop it out of the Tab order.
  const closeNavIfDrawer = useCallback(() => {
    if (overlayDrawer) setNavOpen(false);
  }, [overlayDrawer]);
  useEffect(() => {
    const justOpened = navOpen && !wasOpenRef.current;
    wasOpenRef.current = navOpen;
    if (!navOpen || !overlayDrawer) return;
    if (justOpened) {
      railRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Leave Escape to an open modal or side panel; the panel's window
      // listener runs after this one.
      if (document.querySelector('.cds--modal.is-visible, .cds--side-panel--open')) return;
      setNavOpen(false);
      focusNavToggle();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [navOpen, overlayDrawer, focusNavToggle]);

  const showRail = credentials != null;

  // Keyed by route so a page crash is contained to the main region
  // (Header/rail/footer survive) and resets on navigation.
  const page = (
    <div className={styles.mainInner}>
      <GuestBanner />
      <ErrorBoundary key={location.pathname}>
        <Outlet />
      </ErrorBoundary>
    </div>
  );
  const floating = (
    <>
      <BackToTop />
      <RateLimitToast />
      <Toaster />
    </>
  );

  if (USE_UI_SHELL) {
    // A persistent rail (desktop or keepNavOpen) takes layout space. Otherwise
    // the nav is an overlay drawer closed by onOverlayClick and Escape.
    const persistentRail = showRail && (isDesktop || settings.keepNavOpen);
    return (
      <div className={styles.uiShell}>
        <SkipToContent href="#main" />
        <CarbonHeader aria-label={APP_CONFIG.appName} className={styles.uiHeader}>
          {showRail && (
            <HeaderMenuButton
              aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={navOpen}
              aria-controls="primary-nav"
              onClick={toggleNav}
              isActive={navOpen}
              // Without this Carbon hides the toggle at >= 66rem, making the
              // persistent desktop rail unclosable.
              isCollapsible
            />
          )}
          <HeaderName as={Link} to="/" prefix="">
            {APP_CONFIG.appName}
          </HeaderName>
          <HeaderGlobalBar>
            <Header variant="uishell" />
          </HeaderGlobalBar>
        </CarbonHeader>
        {showRail && (
          <SideNav
            aria-label={NAV_LABEL}
            id="primary-nav"
            expanded={navOpen}
            isFixedNav={persistentRail}
            // Carbon blur-closes the nav whenever focus leaves it, including
            // after a link click. Our Escape and overlay wiring closes it instead.
            addFocusListeners={false}
            addMouseListeners={false}
            onOverlayClick={() => {
              closeNav();
              focusNavToggle();
            }}
          >
            {/* Carbon supplies inert, overlay and expanded state; the rail content stays ours. */}
            <div ref={railRef as React.RefObject<HTMLDivElement>} className={styles.uiRailInner}>
              <LeftRail onNavigate={closeNavIfDrawer} />
            </div>
          </SideNav>
        )}
        <Content
          id="main"
          tabIndex={-1}
          className={`${styles.uiMain} ${persistentRail && navOpen ? styles.uiMainShifted : ''}`}
        >
          {page}
        </Content>
        {/* Carbon's fixed rail would cover the footer; mirror the content offset. */}
        <div className={persistentRail && navOpen ? styles.uiFooterShifted : undefined}>
          <Footer />
        </div>
        {floating}
      </div>
    );
  }

  return (
    <div
      // Without a rail (signed out, guest) the nav-open grid would leave an empty column.
      className={`${styles.shell} ${navOpen && showRail ? styles.navOpen : ''} ${
        settings.keepNavOpen ? styles.pinned : ''
      }`}
    >
      <a href="#main" className={styles.skipLink}>
        Skip to main content
      </a>
      <Header onMenuToggle={toggleNav} menuExpanded={navOpen} />
      <div className={styles.body}>
        {showRail && (
          // `inert` keeps the offscreen drawer's links out of the Tab order while closed.
          <aside
            id="primary-nav"
            ref={railRef}
            className={styles.rail}
            aria-label={NAV_LABEL}
            inert={!navOpen}
          >
            <LeftRail onNavigate={closeNavIfDrawer} />
          </aside>
        )}
        <main id="main" className={styles.main} tabIndex={-1}>
          {page}
        </main>
      </div>

      <Footer />

      {/* Drawer backdrop. A real <button> so it's keyboard-operable (Enter/Space)
          and exposed as a control; removed from the tab order and the a11y tree
          while the drawer is closed (it's then non-interactive via CSS). */}
      <button
        type="button"
        className={styles.scrim}
        onClick={closeNav}
        aria-label="Close navigation"
        tabIndex={navOpen ? 0 : -1}
        aria-hidden={!navOpen}
      />
      {floating}
    </div>
  );
}

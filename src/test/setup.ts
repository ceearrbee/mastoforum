import '@testing-library/jest-dom/vitest';

// jsdom doesn't implement ResizeObserver or IntersectionObserver, which some
// Carbon components (Modal, PageHeader) instantiate on mount. No-op stubs are
// enough for rendering/a11y tests.
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserver as unknown as typeof globalThis.ResizeObserver;
}

// jsdom doesn't implement Element.scrollIntoView; Carbon's ComboBox scrolls
// the highlighted item into view on mount and on keyboard navigation.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom doesn't implement matchMedia either; Carbon's useMatchMedia (Overflow
// Menu, Tabs, ComboBox) calls it on mount. Report "not matched" for every query.
if (typeof globalThis.matchMedia !== 'function') {
  globalThis.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof globalThis.matchMedia;
}

if (!('IntersectionObserver' in globalThis)) {
  class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  globalThis.IntersectionObserver =
    IntersectionObserver as unknown as typeof globalThis.IntersectionObserver;
}

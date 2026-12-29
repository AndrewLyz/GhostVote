import { useEffect } from 'react';
import type { EventTheme } from '../domain/types';
import { getEventThemeMeta, resolveEventTheme } from '../domain/theme';

/**
 * Applies `data-theme` to `document.documentElement` and updates `<meta name="theme-color">`
 * for participant-facing pages (`/` and `/results`). Restores `'minimal'` on unmount so
 * `/admin` stays in its calm dark host console aesthetic.
 */
export function useEventTheme(rawTheme: EventTheme | undefined): EventTheme {
  const theme = resolveEventTheme(rawTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;

    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    const themeColor = getEventThemeMeta(theme).themeColor;
    if (meta) {
      meta.content = themeColor;
    }

    return () => {
      root.dataset.theme = 'minimal';
      if (meta) {
        meta.content = '#131312';
      }
    };
  }, [theme]);

  return theme;
}

/**
 * Returns a full absolute URL for a HashRouter route with optional ?event=<eventId>
 * (e.g. https://user.github.io/GhostVote/#/?event=ny2026), so opening it with
 * target="_blank" from a standalone PWA launches cleanly in the browser.
 */
export function getAppRouteUrl(
  route: '/' | '/results' | '/admin',
  eventId?: string | null
): string {
  const { origin, pathname } = window.location;
  const cleanPath = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const query = eventId ? `?event=${encodeURIComponent(eventId)}` : '';
  return `${origin}${cleanPath}#${route}${query}`;
}

export function getVotingUrl(eventId?: string | null): string {
  return getAppRouteUrl('/', eventId);
}

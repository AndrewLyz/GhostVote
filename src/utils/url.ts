/**
 * Returns a full absolute URL for a HashRouter route
 * (e.g. https://user.github.io/GhostVote/#/results), so opening it with
 * target="_blank" from a standalone PWA launches in the browser cleanly.
 */
export function getAppRouteUrl(route: '/' | '/results' | '/admin'): string {
  const { origin, pathname } = window.location;
  const cleanPath = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${origin}${cleanPath}#${route}`;
}

export function getVotingUrl(): string {
  return getAppRouteUrl('/');
}

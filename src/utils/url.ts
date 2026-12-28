/**
 * Returns the shareable voting URL for HashRouter deployments
 * (e.g. https://user.github.io/GhostVote/#/).
 */
export function getVotingUrl(): string {
  const { origin, pathname } = window.location;
  const cleanPath = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${origin}${cleanPath}#/`;
}

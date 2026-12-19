// Restrict server-side WebSocket targets to the documented feed hosts.
// A broad *.upstox.com suffix could admit unrelated or compromised subdomains.
const ALLOWED_HOSTS = new Set(['ws-api.upstox.com', 'feed.upstox.com']);

export function isAllowedUpstoxFeedUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;

  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  return url.protocol === 'wss:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hash &&
    ALLOWED_HOSTS.has(url.hostname.toLowerCase());
}

// Restrict the server-side WebSocket target to HTTPS-secure Upstox-owned hosts.
// This prevents an unexpected authorization payload from redirecting the feed
// client to arbitrary internal or third-party WebSocket endpoints.
export function isAllowedUpstoxFeedUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;

  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const hostname = url.hostname.toLowerCase();
  return url.protocol === 'wss:' &&
    !url.username &&
    !url.password &&
    (hostname === 'upstox.com' || hostname.endsWith('.upstox.com'));
}

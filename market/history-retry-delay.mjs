/**
 * Convert an upstream Retry-After value (seconds or HTTP-date) into a bounded
 * wait. Invalid/missing values use exponential fallback; callers supply attempt
 * number starting at zero. Never wait less than one second or more than ten.
 */
export function historyRetryDelayMs(retryAfter, attempt, now = Date.now()) {
  const value = String(retryAfter ?? '').trim();
  let delay = Number(value) * 1000;

  if (!value || !Number.isFinite(delay) || delay <= 0) {
    const dateMs = Date.parse(value);
    delay = value && Number.isFinite(dateMs) ? dateMs - now : NaN;
  }

  if (!Number.isFinite(delay) || delay <= 0) {
    const safeAttempt = Number.isInteger(attempt) && attempt >= 0
      ? Math.min(attempt, 10)
      : 0;
    delay = 1500 * (2 ** safeAttempt);
  }

  return Math.max(1000, Math.min(delay, 10000));
}

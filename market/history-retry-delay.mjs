/**
 * Convert an upstream Retry-After value (delta-seconds or HTTP-date) into a
 * bounded wait. Invalid/missing values use exponential fallback; callers supply
 * attempt number starting at zero. Never wait less than one second or more than ten.
 */
export function historyRetryDelayMs(retryAfter, attempt, now = Date.now()) {
  const value = String(retryAfter ?? '').trim();
  let delay = NaN;
  let validRetryAfter = false;

  // RFC delta-seconds is an integer token, not a decimal or exponent.
  if (/^\\d+$/.test(value)) {
    delay = Number(value) * 1000;
    validRetryAfter = Number.isFinite(delay);
  } else if (value) {
    // Accept the canonical IMF-fixdate form only. Date.parse alone accepts
    // non-HTTP strings (for example "tomorrow"), which are not Retry-After dates.
    const isHttpDate = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \\d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{4} \\d{2}:\\d{2}:\\d{2} GMT$/.test(value);
    const dateMs = isHttpDate ? Date.parse(value) : NaN;
    if (Number.isFinite(dateMs)) {
      delay = dateMs - now;
      validRetryAfter = true;
    }
  }

  if (!validRetryAfter) {
    const safeAttempt = Number.isInteger(attempt) && attempt >= 0
      ? Math.min(attempt, 10)
      : 0;
    delay = 1500 * (2 ** safeAttempt);
  }

  return Math.max(1000, Math.min(delay, 10000));
}

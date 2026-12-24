// Upstox V3 timestamps can be represented as seconds, milliseconds,
// microseconds, nanoseconds, or an ISO date string. Convert them to epoch
// milliseconds without ever substituting the local receipt time.
export function toEpochMilliseconds(value) {
  if (value == null || value === '') return NaN;

  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    // Provider ISO timestamps must include an explicit timezone; Date.parse
    // otherwise interprets timezone-less values in the server's local zone.
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value.trim());
    if (!match) return NaN;

    const [, yearText, monthText, dayText, hourText, minuteText, secondText,
      , zone, , offsetHourText, offsetMinuteText] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (
      month < 1 || month > 12 ||
      day < 1 || day > daysInMonth[month - 1] ||
      hour > 23 || minute > 59 || second > 59
    ) return NaN;

    if (zone !== 'Z') {
      const offsetHour = Number(offsetHourText);
      const offsetMinute = Number(offsetMinuteText);
      // ISO-8601 civil offsets are bounded by ±14:00.
      if (offsetHour > 14 || offsetMinute > 59 ||
          (offsetHour === 14 && offsetMinute !== 0)) return NaN;
    }

    const parsed = Date.parse(value.trim());
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return NaN;

  if (numeric >= 1e17) return numeric / 1e6; // nanoseconds -> milliseconds
  if (numeric >= 1e14) return numeric / 1e3; // microseconds -> milliseconds
  if (numeric >= 1e11) return numeric;       // already milliseconds
  if (numeric >= 1e9) return numeric * 1e3;  // seconds -> milliseconds
  return NaN;
}

export function normalizeUpstoxFeedTick(symbol, ltpc, currentTs, nowMs = Date.now()) {
  const rawPrice = ltpc?.ltp;
  // Accept only provider numbers or non-empty numeric strings. Number(true)
  // and Number([value]) are coercible but are not valid quote representations.
  const price = typeof rawPrice === 'number'
    ? rawPrice
    : typeof rawPrice === 'string' && rawPrice.trim() !== ''
      ? Number(rawPrice.trim())
      : NaN;
  let timestampMs = toEpochMilliseconds(currentTs);

  // The feed envelope timestamp is preferred. Use the instrument trade
  // timestamp only when the envelope value is missing or malformed.
  if (!Number.isFinite(timestampMs)) {
    timestampMs = toEpochMilliseconds(ltpc?.ltt);
  }

  if (
    typeof symbol !== 'string' ||
    !symbol.trim() ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isFinite(timestampMs) ||
    timestampMs < Date.UTC(2000, 0, 1) ||
    timestampMs > Number(nowMs) + 60000
  ) {
    return null;
  }

  return {
    symbol: symbol.trim(),
    price,
    asOf: new Date(timestampMs).toISOString()
  };
}

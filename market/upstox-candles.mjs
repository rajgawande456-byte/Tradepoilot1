const MIN_CANDLE_TIME_SECONDS = Math.floor(Date.UTC(2000, 0, 1) / 1000);
const DEFAULT_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

// Upstox V3 historical candles are [timestamp, open, high, low, close, volume, oi].
// Only normalize values that match that provider shape; never fill missing prices.
function parseCandleTime(value) {
  if (
    typeof value === 'number' ||
    (typeof value === 'string' && /^\d+$/.test(value.trim()))
  ) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return NaN;
    // Contemporary epoch seconds are ~1e9 and milliseconds ~1e12.
    // A 1e12 cutoff misclassifies valid millisecond timestamps from 2000–2001.
    return Math.floor(numeric > 1e11 ? numeric / 1000 : numeric);
  }

  if (typeof value !== 'string' || !value.trim()) return NaN;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : NaN;
}

function parseFiniteNumber(value) {
  // Provider JSON numeric fields may be numbers or non-empty numeric strings.
  // Reject coercible booleans, arrays, and objects instead of turning them
  // into plausible OHLC, volume, or open-interest values.
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

export function normalizeUpstoxCandles(
  rows,
  {
    nowMs = Date.now(),
    futureToleranceMs = DEFAULT_FUTURE_TOLERANCE_MS
  } = {}
) {
  const now = Number(nowMs);
  if (!Array.isArray(rows) || !Number.isFinite(now)) return [];

  const tolerance = Number(futureToleranceMs);
  // Never let caller configuration widen the provider timestamp trust window.
  const safeTolerance = Number.isFinite(tolerance) && tolerance >= 0
    ? Math.min(tolerance, MAX_FUTURE_TOLERANCE_MS)
    : DEFAULT_FUTURE_TOLERANCE_MS;
  const latestAllowedTime = Math.floor((now + safeTolerance) / 1000);
  const uniqueByTime = new Map();
  const conflictedTimes = new Set();

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;

    const time = parseCandleTime(row[0]);
    if (
      !Number.isFinite(time) ||
      time < MIN_CANDLE_TIME_SECONDS ||
      time > latestAllowedTime
    ) {
      continue;
    }

    const open = parseFiniteNumber(row[1]);
    const high = parseFiniteNumber(row[2]);
    const low = parseFiniteNumber(row[3]);
    const close = parseFiniteNumber(row[4]);
    const volume = parseFiniteNumber(row[5]);
    const oi = row[6] == null ? null : parseFiniteNumber(row[6]);

    if (
      ![open, high, low, close, volume].every(Number.isFinite) ||
      [open, high, low, close].some(value => value <= 0) ||
      !Number.isSafeInteger(volume) ||
      (oi !== null && !Number.isSafeInteger(oi)) ||
      volume < 0 ||
      (oi !== null && oi < 0) ||
      high < Math.max(open, close) ||
      low > Math.min(open, close) ||
      high < low
    ) {
      continue;
    }

    const normalized = { time, open, high, low, close, volume, oi };
    const previous = uniqueByTime.get(time);
    if (previous) {
      // Exact duplicate rows are harmless; conflicting payloads have no reliable
      // ordering signal, so exclude that timestamp rather than choosing by array order.
      if (Object.keys(normalized).some(key => normalized[key] !== previous[key])) {
        uniqueByTime.delete(time);
        conflictedTimes.add(time);
      }
      continue;
    }
    if (!conflictedTimes.has(time)) uniqueByTime.set(time, normalized);
  }

  return [...uniqueByTime.values()].sort((a, b) => a.time - b.time);
}

import { toEpochMilliseconds } from './upstox-timestamp.mjs';

const SUPPORTED_INTERVALS = new Set([60, 300, 900, 3600]);
const NSE_SESSION_OPEN_UTC_SECONDS = 3 * 60 * 60 + 45 * 60; // 09:15 IST
const NSE_IST_OFFSET_MS = 330 * 60 * 1000;
const NSE_SESSION_OPEN_MINUTES = 9 * 60 + 15;
const NSE_SESSION_CLOSE_MINUTES = 15 * 60 + 30;

function isNseRegularSession(timestampMs) {
  const ist = new Date(timestampMs + NSE_IST_OFFSET_MS);
  const weekday = ist.getUTCDay();
  const minuteOfDay = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return weekday >= 1 && weekday <= 5 &&
    minuteOfDay >= NSE_SESSION_OPEN_MINUTES &&
    minuteOfDay < NSE_SESSION_CLOSE_MINUTES;
}

function rejected(reason) { return { accepted: false, reason }; }

/** Validate a backend market tick and merge it into a forming OHLC candle.
 * A price-only tick has no candle volume, so volume stays null unless it
 * was already supplied by a historical candle. */
export function applyLiveTick({
  candles = [], tick, symbol, intervalSeconds, maxAgeMs = 15000,
  lastSequence = null, lastTickAtMs = null, nowMs = Date.now()
} = {}) {
  if (!Array.isArray(candles)) return rejected('invalid_candles');
  if (!hasStrictlyIncreasingCandleTimes(candles)) return rejected('invalid_candle_order');
  if (typeof symbol !== 'string' || !symbol.trim()) return rejected('invalid_symbol');
  if (!SUPPORTED_INTERVALS.has(Number(intervalSeconds))) return rejected('invalid_interval');
  if (!tick || typeof tick !== 'object' || Array.isArray(tick)) return rejected('invalid_tick');
  if (tick.symbol !== symbol) return rejected('symbol_mismatch');
  if (typeof tick.provider !== 'string' || !tick.provider.trim()) return rejected('unverified_provider');
  if (!Number.isSafeInteger(tick.sequence) || tick.sequence < 0) return rejected('invalid_sequence');
  if (typeof tick.price !== 'number' || !Number.isFinite(tick.price) || tick.price <= 0) return rejected('invalid_price');
  if (typeof tick.asOf !== 'string' || !tick.asOf.trim()) return rejected('missing_timestamp');

  // Reuse the provider's strict parser: local-time and impossible ISO strings
  // must never be interpreted using the server's timezone or Date.parse alone.
  const timestampMs = toEpochMilliseconds(tick.asOf);
  const maxAge = Number(maxAgeMs);
  const providerFreshness = tick.freshnessMs;
  if (!Number.isFinite(timestampMs)) return rejected('invalid_timestamp');
  if (!Number.isFinite(nowMs)) return rejected('invalid_clock');
  if (!Number.isFinite(maxAge) || maxAge < 0) return rejected('invalid_freshness_window');
  // Re-check age at the consumer: provider freshness is measured before network
  // delivery and can become stale while a tick is queued or in transit.
  const observedAge = nowMs - timestampMs;
  if (observedAge < -5000 || observedAge > maxAge) return rejected('stale_or_future_tick');
  if (typeof providerFreshness !== 'number' || !Number.isFinite(providerFreshness) || providerFreshness < 0) {
    return rejected('missing_freshness');
  }
  if (providerFreshness > maxAge) return rejected('stale_or_future_tick');
  if (!isNseRegularSession(timestampMs)) return rejected('outside_nse_session');
  const sequenceRegressed = lastSequence != null && tick.sequence < lastSequence;
  const exchangeTimeAdvanced = lastTickAtMs != null && timestampMs > lastTickAtMs;
  if (lastSequence != null && tick.sequence <= lastSequence && !(sequenceRegressed && exchangeTimeAdvanced)) {
    return rejected('out_of_order_sequence');
  }
  if (lastTickAtMs != null && timestampMs < lastTickAtMs) return rejected('out_of_order_timestamp');

  const seconds = Math.floor(timestampMs / 1000);
  const utcDayStart = Math.floor(seconds / 86400) * 86400;
  let sessionAnchor = utcDayStart + NSE_SESSION_OPEN_UTC_SECONDS;
  if (seconds < sessionAnchor) sessionAnchor -= 86400;
  const bucket = sessionAnchor + Math.floor((seconds - sessionAnchor) / Number(intervalSeconds)) * Number(intervalSeconds);
  const lastBar = candles.length ? candles[candles.length - 1] : null;
  // Never use a malformed chart tail as the base of a new live OHLC update.
  if (lastBar && !isValidChartCandle(lastBar)) return rejected('invalid_last_candle');
  if (lastBar && bucket < Number(lastBar.time)) {
    return rejected('older_than_chart');
  }

  const base = lastBar && Number(lastBar.time) === bucket ? lastBar : null;
  // Chart history may arrive as numeric strings from serialized caches.
  // Normalize the matching base bar before returning an updated live candle,
  // so the live path always emits numeric OHLCV fields.
  const baseOpen = base ? Number(base.open) : tick.price;
  const baseHigh = base ? Number(base.high) : tick.price;
  const baseLow = base ? Number(base.low) : tick.price;
  const baseVolume = base && base.volume != null ? Number(base.volume) : null;
  const candle = {
    time: bucket,
    open: baseOpen,
    high: Math.max(baseHigh, tick.price),
    low: Math.min(baseLow, tick.price),
    close: tick.price,
    volume: baseVolume
  };
  const nextCandles = candles.slice();
  if (base) nextCandles[nextCandles.length - 1] = candle;
  else nextCandles.push(candle);

  return {
    accepted: true, candles: nextCandles, liveCandle: candle,
    lastSequence: tick.sequence, lastTickAtMs: timestampMs, price: tick.price
  };
}


function isChartNumberInput(value) {
  return typeof value === 'number' ||
    (typeof value === 'string' && value.trim() !== '');
}

function hasStrictlyIncreasingCandleTimes(candles) {
  let previousTime = null;
  for (const candle of candles) {
    if (!candle || typeof candle !== 'object' || Array.isArray(candle) ||
        !isChartNumberInput(candle.time)) return false;
    const time = Number(candle.time);
    if (!Number.isSafeInteger(time) || time <= 0 ||
        (previousTime !== null && time <= previousTime)) return false;
    previousTime = time;
  }
  return true;
}

function isValidChartCandle(candle) {
  if (!candle || typeof candle !== 'object' || Array.isArray(candle)) return false;
  if (![candle.time, candle.open, candle.high, candle.low, candle.close]
    .every(isChartNumberInput)) return false;
  if (candle.volume != null && !isChartNumberInput(candle.volume)) return false;
  const time = Number(candle.time);
  const open = Number(candle.open);
  const high = Number(candle.high);
  const low = Number(candle.low);
  const close = Number(candle.close);
  const volume = candle.volume == null ? null : Number(candle.volume);
  return Number.isSafeInteger(time) && time > 0 &&
    [open, high, low, close].every(Number.isFinite) &&
    [open, high, low, close].every(value => value > 0) &&
    high >= Math.max(open, close) &&
    low <= Math.min(open, close) &&
    high >= low &&
    (volume === null || (Number.isFinite(volume) && volume >= 0));
}

/**
 * Reconcile a live candle received while a historical request was in flight.
 * Historical open/volume remain authoritative for a matching bucket; live
 * high/low/close are merged without inventing volume or moving time backwards.
 */
export function mergeHistoryWithLiveCandle(historyCandles, liveCandle) {
  if (!Array.isArray(historyCandles)) return [];
  const byTime = new Map();
  for (const candle of historyCandles) {
    if (!isValidChartCandle(candle)) continue;
    byTime.set(Number(candle.time), {
      ...candle,
      time: Number(candle.time),
      open: Number(candle.open),
      high: Number(candle.high),
      low: Number(candle.low),
      close: Number(candle.close),
      volume: candle.volume == null ? null : Number(candle.volume)
    });
  }
  const merged = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (!isValidChartCandle(liveCandle)) return merged;

  const liveTime = Number(liveCandle.time);
  const latest = merged[merged.length - 1];
  if (latest && liveTime < latest.time) return merged;

  const existingIndex = merged.findIndex(candle => candle.time === liveTime);
  if (existingIndex >= 0) {
    const historical = merged[existingIndex];
    const liveVolume = liveCandle.volume == null ? null : Number(liveCandle.volume);
    merged[existingIndex] = {
      ...historical,
      high: Math.max(historical.high, Number(liveCandle.high)),
      low: Math.min(historical.low, Number(liveCandle.low)),
      close: Number(liveCandle.close),
      volume: Number.isFinite(historical.volume) && historical.volume >= 0
        ? historical.volume
        : Number.isFinite(liveVolume) && liveVolume >= 0
          ? liveVolume
          : null
    };
  } else if (!latest || liveTime > latest.time) {
    merged.push({
      ...liveCandle,
      time: liveTime,
      open: Number(liveCandle.open),
      high: Number(liveCandle.high),
      low: Number(liveCandle.low),
      close: Number(liveCandle.close),
      volume: liveCandle.volume == null ? null : Number(liveCandle.volume)
    });
  }
  return merged;
}

if (typeof window !== 'undefined') window.TradePilotLiveCandle = { applyLiveTick, mergeHistoryWithLiveCandle };

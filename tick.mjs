import { MarketDataProviderError } from './market/provider.mjs';

function parseProviderTimestamp(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) return NaN;
    // Accept explicit Unix seconds or milliseconds only; reject ambiguous ranges.
    if (value >= 1_000_000_000 && value < 1_000_000_000_000) return value * 1000;
    if (value >= 1_000_000_000_000 && value <= 8_640_000_000_000_000) return value;
    return NaN;
  }
  if (typeof value !== 'string' || !value.trim()) return NaN;

  // Provider strings must carry an explicit timezone. Date.parse alone accepts
  // locale-dependent and timezone-less strings that can shift market timestamps.
  const isoWithTimezone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoWithTimezone.test(value)) return NaN;
  return Date.parse(value);
}

function parseFiniteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

export function normalizeTick(raw, providerName = 'verified-provider') {
  if (!raw || typeof raw !== 'object') throw new MarketDataProviderError('INVALID_PROVIDER_EVENT', 'Provider event must be an object.');
  const symbol = typeof raw.symbol === 'string' ? raw.symbol.trim() : '';
  // Keep provider-controlled identifiers bounded and free of control characters
  // before they are propagated to logs, subscriptions, or browser clients.
  const validSymbol = symbol.length > 0 && symbol.length <= 128 && !/[\u0000-\u001f\u007f]/.test(symbol);
  const sequence = parseFiniteNumber(raw.sequence ?? raw.seq);
  const price = parseFiniteNumber(raw.price ?? raw.last);
  const timestampValue = raw.asOf ?? raw.timestamp ?? raw.ts;
  const timestamp = parseProviderTimestamp(timestampValue);
  if (!validSymbol || !Number.isSafeInteger(sequence) || sequence < 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(timestamp)) {
    throw new MarketDataProviderError('INVALID_PROVIDER_EVENT', 'Provider event failed symbol/sequence/price/timestamp validation.');
  }
  return { symbol, sequence, price, asOf: new Date(timestamp).toISOString(), provider: providerName };
}

export function validateSequenceAndFreshness(tick, previousSequence, maxAgeMs = 15000, previousTimestampMs = null) {
  const timestampMs = Date.parse(tick.asOf);
  const age = Date.now() - timestampMs;
  if (!Number.isFinite(age) || age < -5000 || age > maxAgeMs) {
    throw new MarketDataProviderError('STALE_MARKET_DATA', 'Provider event failed freshness validation.');
  }
  if (previousSequence != null && tick.sequence <= previousSequence) {
    throw new MarketDataProviderError('OUT_OF_ORDER_EVENT', 'Provider event sequence is not strictly increasing.');
  }
  if (previousTimestampMs != null && timestampMs < previousTimestampMs) {
    throw new MarketDataProviderError('OUT_OF_ORDER_TIMESTAMP', 'Provider event exchange timestamp moved backwards.');
  }
  return { ...tick, freshnessMs: Math.max(0, age) };
}

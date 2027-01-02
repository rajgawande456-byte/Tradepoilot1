import crypto from 'node:crypto';

import { normalizeTick, validateSequenceAndFreshness } from '../tick.mjs';

export class MarketStreamError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.name = 'MarketStreamError';
    this.code = code;
    this.status = status;
  }
}

const ALLOWED_SYMBOLS = new Set(['NIFTY 50', 'BANKNIFTY', 'FINNIFTY']);
// The ws package's send() returns undefined; bufferedAmount is the reliable
// signal that queued outbound data is growing faster than the client can read.
const MAX_CLIENT_BUFFERED_BYTES = 1024 * 1024;
// Configuration must not disable stale-feed protection with an unbounded age.
const MAX_MARKET_TICK_AGE_MS = 60_000;

function isClientBackpressured(socket, sendResult) {
  return sendResult === false ||
    (Number.isFinite(socket?.bufferedAmount) && socket.bufferedAmount >= MAX_CLIENT_BUFFERED_BYTES);
}

export function isAllowedSymbol(symbol) {
  // Symbols are identifiers, not values to coerce. Reject objects, arrays,
  // booleans, and numbers rather than invoking attacker-controlled toString().
  return typeof symbol === 'string' && ALLOWED_SYMBOLS.has(symbol.trim());
}

export function createMarketStream({ provider = null, maxAgeMs = 15000 } = {}) {
  const configuredMaxAgeMs = Number(maxAgeMs);
  const safeMaxAgeMs = Number.isFinite(configuredMaxAgeMs) && configuredMaxAgeMs > 0
    ? Math.min(configuredMaxAgeMs, MAX_MARKET_TICK_AGE_MS)
    : 15000;
  const clients = new Map();
  const lastSeq = new Map();
  const lastTimestampMs = new Map();

  function authorizeSymbol(symbol) {
    if (!isAllowedSymbol(symbol)) throw new MarketStreamError('SYMBOL_NOT_ALLOWED', 'Requested market symbol is not allow-listed.', 403);
  }

  function publish(raw, providerName = 'verified-provider') {
    if (!provider) throw new MarketStreamError('MARKET_DATA_NOT_CONFIGURED', 'No verified market-data provider is configured.');
    const tick = normalizeTick(raw, providerName);
    authorizeSymbol(tick.symbol);
    const validated = validateSequenceAndFreshness(tick, lastSeq.get(tick.symbol), safeMaxAgeMs, lastTimestampMs.get(tick.symbol));

    // Update ordering watermarks only after all validation has passed.
    lastSeq.set(tick.symbol, validated.sequence);
    lastTimestampMs.set(tick.symbol, Date.parse(validated.asOf));

    const message = JSON.stringify({ type: 'market_tick', data: validated });
    for (const [client, subscribedSymbol] of clients) {
      if (subscribedSymbol !== validated.symbol) continue;
      try {
        // Stop before enqueueing another tick when the client is already saturated.
        if (isClientBackpressured(client)) {
          clients.delete(client);
          try { client.close?.(1013); } catch {}
          continue;
        }
        // A false write result or a newly saturated buffer means this client
        // cannot keep up; reconnecting gives it current data without stale backlog.
        const sendResult = client.send(message);
        if (isClientBackpressured(client, sendResult)) {
          clients.delete(client);
          try { client.close?.(1013); } catch {}
        }
      } catch {
        clients.delete(client);
        try { client.close?.(1011); } catch {}
      }
    }
    return validated;
  }

  return {
    configured: Boolean(provider),
    protocol: 'websocket',
    allowedSymbols: [...ALLOWED_SYMBOLS],
    addClient(socket, symbol) {
      if (!provider) throw new MarketStreamError('MARKET_DATA_NOT_CONFIGURED', 'No verified market-data provider is configured.');
      const safeSymbol = typeof symbol === 'string' ? symbol.trim() : symbol;
      authorizeSymbol(safeSymbol);
      clients.set(socket, safeSymbol);
      const cleanup = () => clients.delete(socket);
      try {
        // Do not enqueue even the status frame if the socket is already saturated.
        if (isClientBackpressured(socket)) {
          cleanup();
          try { socket.close?.(1013); } catch {}
          return cleanup;
        }
        const sendResult = socket.send(JSON.stringify({ type: 'stream_status', status: 'connected', symbol: safeSymbol, transport: 'websocket' }));
        if (isClientBackpressured(socket, sendResult)) {
          cleanup();
          try { socket.close?.(1013); } catch {}
          return cleanup;
        }
      } catch (error) {
        cleanup();
        throw error;
      }
      return cleanup;
    },
    publish,
    clientCount: () => clients.size,
    resetSequences: () => {
      lastSeq.clear();
      lastTimestampMs.clear();
    }
  };
}

export function websocketAcceptKey(secWebSocketKey) {
  return crypto.createHash('sha1').update(`${secWebSocketKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
}

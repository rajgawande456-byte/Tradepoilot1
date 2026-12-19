import WebSocket from 'ws';
import protobuf from 'protobufjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeUpstoxFeedTick } from './upstox-timestamp.mjs';
import { isAllowedUpstoxFeedUrl } from './upstox-feed-url.mjs';

const KEYS = {
  'NIFTY 50': 'NSE_INDEX|Nifty 50',
  BANKNIFTY: 'NSE_INDEX|Nifty Bank',
  FINNIFTY: 'NSE_INDEX|Nifty Fin Service'
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STABLE_CONNECTION_MS = 30000;
let rootPromise;

function getFeedType() {
  if (!rootPromise) {
    rootPromise = protobuf
      .load(path.join(__dirname, 'MarketDataFeedV3.proto'))
      .then(root => root.lookupType('com.upstox.marketdatafeederv3udapi.rpc.proto.FeedResponse'));
  }
  return rootPromise;
}

export function startUpstoxStream({ token, marketStream, onStatus = () => {} } = {}) {
  if (!token || !marketStream) return () => {};

  let stopped = false;
  let ws = null;
  let timer = null;
  let stabilityTimer = null;
  let attempt = 0;
  let seq = 0;

  async function connect() {
    if (stopped) return;

    try {
      const auth = await fetch(
        'https://api.upstox.com/v3/feed/market-data-feed/authorize',
        {
          headers: {
            Accept: 'application/json',
            Authorization: 'Bearer ' + token
          },
          signal: AbortSignal.timeout(10000)
        }
      );

      // Shutdown may happen while authorization is in flight. Do not create
      // a new transport after the caller has stopped this stream.
      if (stopped) return;
      if (!auth.ok) throw new Error('Feed authorization HTTP ' + auth.status);

      const body = await auth.json();
      if (stopped) return;

      const url = body?.data?.authorized_redirect_uri;
      if (!isAllowedUpstoxFeedUrl(url)) {
        throw new Error('Secure Upstox feed URL missing or not allow-listed');
      }

      const FeedResponse = await getFeedType();
      if (stopped) return;

      const socket = new WebSocket(url, { followRedirects: false, handshakeTimeout: 15000 });
      ws = socket;

      socket.on('open', () => {
        if (stopped || ws !== socket) {
          socket.close();
          return;
        }
        // A brief open followed by a close is still a failed connection.
        // Reset exponential backoff only after a sustained healthy session.
        if (stabilityTimer) clearTimeout(stabilityTimer);
        stabilityTimer = setTimeout(() => {
          stabilityTimer = null;
          if (!stopped && ws === socket) attempt = 0;
        }, STABLE_CONNECTION_MS);
        onStatus('connected');
        socket.send(Buffer.from(JSON.stringify({
          guid: 'tradepilot-' + Date.now(),
          method: 'sub',
          data: { mode: 'full', instrumentKeys: Object.values(KEYS) }
        })), { binary: true });
      });

      socket.on('message', (data, isBinary) => {
        if (stopped || ws !== socket || !isBinary) return;

        try {
          const decoded = FeedResponse.decode(data);
          const obj = FeedResponse.toObject(decoded, {
            longs: Number,
            enums: String,
            defaults: false
          });
          const feeds = obj.feeds || {};

          for (const [symbol, key] of Object.entries(KEYS)) {
            const feed = feeds[key];
            if (!feed) continue;

            const ltpc =
              feed.ltpc ||
              feed.ff?.indexFF?.ltpc ||
              feed.ff?.marketFF?.ltpc ||
              feed.fullFeed?.indexFF?.ltpc ||
              feed.fullFeed?.marketFF?.ltpc ||
              feed.firstLevelWithGreeks?.ltpc;

            const tick = normalizeUpstoxFeedTick(symbol, ltpc, obj.currentTs);
            if (!tick) continue;

            try {
              marketStream.publish({
                ...tick,
                sequence: ++seq
              }, 'UPSTOX V3 WS');
              onStatus('tick_received:' + symbol);
            } catch (error) {
              onStatus('tick_rejected:' + symbol + ':' + (error?.code || 'unknown'));
            }
          }
        } catch {
          onStatus('decode_error');
        }
      });

      socket.on('error', () => {
        if (!stopped && ws === socket) onStatus('error');
      });
      socket.on('close', () => {
        if (stopped || ws !== socket) return;
        ws = null;
        if (stabilityTimer) {
          clearTimeout(stabilityTimer);
          stabilityTimer = null;
        }
        onStatus('disconnected');
        schedule();
      });
    } catch (error) {
      if (!stopped) {
        onStatus('error:' + (error?.message || 'connection_failed'));
        schedule();
      }
    }
  }

  function schedule() {
    if (stopped || timer) return;
    const delay = Math.min(30000, 1000 * (2 ** attempt));
    attempt += 1;
    timer = setTimeout(() => {
      timer = null;
      connect();
    }, delay);
  }

  connect();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (stabilityTimer) clearTimeout(stabilityTimer);
    if (ws) {
      ws.removeAllListeners('close');
      ws.close();
    }
  };
}

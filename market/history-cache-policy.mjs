const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'ECONNREFUSED'
]);

const TRANSIENT_ERROR_NAMES = new Set([
  'TypeError',
  'AbortError',
  'TimeoutError'
]);

/**
 * Only provider/server/network failures may use the last validated history
 * response. Client/validation errors must surface instead of masking bad input.
 */
export function isTransientHistoryFailure(error) {
  const status = Number(error?.status);
  // Rate limiting is an upstream availability condition: callers may use only
  // their already-validated, age-bounded cache and must label it stale.
  if (status === 408 || status === 429 || (Number.isFinite(status) && status >= 500 && status <= 599)) {
    return true;
  }

  if (TRANSIENT_ERROR_NAMES.has(error?.name)) {
    return true;
  }

  const networkCode = error?.code || error?.cause?.code;
  return TRANSIENT_NETWORK_CODES.has(networkCode);
}

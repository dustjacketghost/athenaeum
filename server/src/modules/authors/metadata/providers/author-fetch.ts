import { providerRequestKey, recordProviderRequest, recordProviderRequestError } from '../../../../common/provider-cache/provider-call-context';

/**
 * Every author provider HTTP call goes through here, so the metadata cache can see how each request
 * ended. A provider that skips it could have a failure cached as an empty answer.
 */
export async function authorProviderFetch(url: string | URL, init?: RequestInit): Promise<Response> {
  const requestKey = providerRequestKey(url, init);
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (error) {
    recordProviderRequestError(requestKey, error);
    throw error;
  }
  recordProviderRequest(requestKey, { kind: 'status', status: res.status });
  return res;
}

/** The per-request timeout, cut short when the caller's deadline aborts first. */
export function authorRequestSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** The first error code (such as ENOTFOUND or ECONNRESET) in a failed request's cause chain. */
export function fetchErrorCode(error: unknown): string | undefined {
  let current = error;
  for (let depth = 0; current !== null && typeof current === 'object' && depth < 5; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** A plain sentence for a request that never got an answer, shown in the failed enrichment list. */
export function describeProviderFetchError(provider: string, error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError') return `${provider} did not answer in time`;
  if (name === 'AbortError') return `The request to ${provider} was stopped before it finished`;
  if (name === 'SyntaxError') return `${provider} sent back an answer that could not be read`;
  const code = fetchErrorCode(error);
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `Could not reach ${provider}: its web address could not be looked up (${code})`;
  if (code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT') return `${provider} did not answer in time (${code})`;
  return code ? `Could not reach ${provider} (${code})` : `Could not reach ${provider}`;
}

/** A plain sentence for an HTTP error answer, shown in the failed enrichment list. */
export function describeProviderHttpError(provider: string, status: number): string {
  if (status === 429) return `${provider} asked us to slow down (too many requests)`;
  if (status === 401 || status === 403) return `${provider} refused the request (HTTP ${status})`;
  if (status === 404) return `${provider} has no page at that address (HTTP 404)`;
  if (status >= 500) return `${provider} had a problem on its side (HTTP ${status})`;
  return `${provider} answered with an error (HTTP ${status})`;
}

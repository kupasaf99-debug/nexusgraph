"use client";

export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Codes that mean "the key is missing or wrong": UI should open the key dialog. */
export const KEY_ERRORS = new Set(["NO_API_KEY", "INVALID_API_KEY"]);

const KEY_STORAGE = "nexusgraph.apiKey";

export function getApiKey(): string | null {
  try {
    return localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
}

export function setApiKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage unavailable: key lives only for this session */
  }
}

export async function post<T>(path: string, body: unknown, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  const key = getApiKey();
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 200_000);
  // AbortSignal.any is recent (Chrome 116 / Safari 17.4); fall back to the caller's signal.
  const signal = opts.signal ? (typeof AbortSignal.any === "function" ? AbortSignal.any([opts.signal, timeout]) : opts.signal) : timeout;
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { "x-anthropic-key": key } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "TimeoutError") throw new ApiError("The request timed out. Try a smaller source or retry.", "TIMEOUT", 0);
    if ((err as Error).name === "AbortError") throw new ApiError("Cancelled.", "ABORTED", 0);
    throw new ApiError("Network error: the NexusGraph server is unreachable.", "NETWORK", 0);
  }
  const data = (await res.json().catch(() => null)) as ({ error?: string; code?: string } & T) | null;
  if (!res.ok || !data) {
    const fallback = res.status === 413 ? "This source is too large to upload in one request." : `Request failed (HTTP ${res.status}).`;
    throw new ApiError(data?.error ?? fallback, data?.code ?? "HTTP_ERROR", res.status);
  }
  return data as T;
}

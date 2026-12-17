export interface HfTokenCheckResult {
  present: boolean;
  valid: boolean;
  checkedAtMs: number;
  username?: string;
  reason?: string;
  status: 'missing' | 'valid' | 'invalid' | 'unchecked' | 'offline';
}

export function getConfiguredHfToken(): string | undefined {
  const tok = process.env.HF_TOKEN?.trim();
  if (!tok || tok === 'MY_HF_TOKEN') return undefined;
  return tok;
}

let cachedTokenValue: string | undefined;
let cachedTokenCheck: HfTokenCheckResult | null = null;
const TOKEN_CACHE_TTL_MS = 180_000;

export function clearHfTokenValidationCache() {
  cachedTokenValue = undefined;
  cachedTokenCheck = null;
}

export function getCachedHfTokenValidation(): HfTokenCheckResult {
  const token = getConfiguredHfToken();
  if (!token) {
    return {
      present: false,
      valid: false,
      checkedAtMs: Date.now(),
      status: 'missing',
      reason: 'HF_TOKEN is not set.',
    };
  }
  if (cachedTokenCheck && cachedTokenValue === token && Date.now() - cachedTokenCheck.checkedAtMs < TOKEN_CACHE_TTL_MS) {
    return cachedTokenCheck;
  }
  return {
    present: true,
    valid: false,
    checkedAtMs: 0,
    status: 'unchecked',
    reason: 'HF_TOKEN has not yet been verified against Hugging Face.',
  };
}

export async function verifyHfTokenLive(
  options?: { force?: boolean; fetchImpl?: typeof fetch; tokenOverride?: string }
): Promise<HfTokenCheckResult> {
  const token = options?.tokenOverride ?? getConfiguredHfToken();
  if (!token) {
    const missing: HfTokenCheckResult = {
      present: false,
      valid: false,
      checkedAtMs: Date.now(),
      status: 'missing',
      reason: 'HF_TOKEN is not set.',
    };
    cachedTokenValue = undefined;
    cachedTokenCheck = missing;
    return missing;
  }

  const now = Date.now();
  if (
    !options?.force &&
    cachedTokenCheck &&
    cachedTokenValue === token &&
    now - cachedTokenCheck.checkedAtMs < TOKEN_CACHE_TTL_MS
  ) {
    return cachedTokenCheck;
  }

  const doFetch = options?.fetchImpl ?? fetch;
  try {
    const res = await doFetch('https://huggingface.co/api/whoami-v2', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4500),
    });

    if (res.status === 401 || res.status === 403) {
      const invalid: HfTokenCheckResult = {
        present: true,
        valid: false,
        checkedAtMs: now,
        status: 'invalid',
        reason: `Configured HF_TOKEN failed Hugging Face authentication (HTTP ${res.status}).`,
      };
      cachedTokenValue = token;
      cachedTokenCheck = invalid;
      return invalid;
    }

    if (!res.ok) {
      const offline: HfTokenCheckResult = {
        present: true,
        valid: false,
        checkedAtMs: now,
        status: 'offline',
        reason: `Unable to verify HF_TOKEN with Hugging Face (HTTP ${res.status}).`,
      };
      cachedTokenValue = token;
      cachedTokenCheck = offline;
      return offline;
    }

    const payload = (await res.json().catch(() => ({}))) as { name?: string };
    const valid: HfTokenCheckResult = {
      present: true,
      valid: true,
      checkedAtMs: now,
      username: typeof payload.name === 'string' ? payload.name : undefined,
      status: 'valid',
      reason: 'HF_TOKEN verified against Hugging Face account API (quota still subject to free tier limits).',
    };
    cachedTokenValue = token;
    cachedTokenCheck = valid;
    return valid;
  } catch (err) {
    const offline: HfTokenCheckResult = {
      present: true,
      valid: false,
      checkedAtMs: now,
      status: 'offline',
      reason: `Network error verifying HF_TOKEN: ${err instanceof Error ? err.message : 'offline'}`,
    };
    cachedTokenValue = token;
    cachedTokenCheck = offline;
    return offline;
  }
}

export function parseRetryAfterSeconds(
  headers?: Headers | null,
  bodyOrMessage?: string
): number | undefined {
  const headerVal = headers?.get('retry-after')?.trim();
  if (headerVal) {
    if (/^\d+$/.test(headerVal)) {
      const sec = Number(headerVal);
      if (Number.isFinite(sec) && sec > 0) {
        return Math.min(1800, Math.max(2, Math.ceil(sec)));
      }
    } else {
      const parsedDate = Date.parse(headerVal);
      if (Number.isFinite(parsedDate)) {
        const diffSec = Math.ceil((parsedDate - Date.now()) / 1000);
        if (diffSec > 0) {
          return Math.min(1800, Math.max(2, diffSec));
        }
      }
    }
  }

  if (bodyOrMessage) {
    const minSecMatch = bodyOrMessage.match(/(?:in|wait|after)\s+(\d+)\s*m(?:in(?:ute)?s?)?\s*(\d+)?\s*s?/i);
    if (minSecMatch) {
      const mins = Number(minSecMatch[1] || 0);
      const secs = Number(minSecMatch[2] || 0);
      const total = mins * 60 + secs;
      if (total > 0) return Math.min(1800, Math.max(5, total));
    }
    const secMatch = bodyOrMessage.match(/(?:in|wait|after|for)\s+(\d+)\s*(?:s|sec|secs|seconds)\b/i);
    if (secMatch) {
      const secs = Number(secMatch[1]);
      if (secs > 0) return Math.min(1800, Math.max(5, secs));
    }
    const hrMinMatch = bodyOrMessage.match(/(\d+)\s*h(?:our)?s?\s*(\d+)?\s*m?/i);
    if (hrMinMatch) {
      const hrs = Number(hrMinMatch[1] || 0);
      const mins = Number(hrMinMatch[2] || 0);
      const total = hrs * 3600 + mins * 60;
      if (total > 0) return Math.min(1800, Math.max(5, total));
    }
  }

  return undefined;
}

import { parseRetryAfterSeconds } from './hfTokenValidator';
import {
  ProviderFailureError,
  type ProviderGenerationRequest,
  type ProviderGenerationResult,
  type ProviderHealthCheck,
  type VideoProviderAdapter,
} from './types';

const MODEL_ENV_MAP: Record<string, string> = {
  'wan-2.1': 'WAN_API_URL',
  'ltx-video': 'LTX_API_URL',
  'hunyuan-video': 'HUNYUAN_API_URL',
  'cogvideox-5b': 'COGVIDEO_API_URL',
};

function isSafeRemoteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata & loopback/private addresses to prevent SSRF
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === '127.0.0.1' ||
      host === 'localhost' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

interface SelfHostedProbeEntry {
  url: string;
  reachable: boolean;
  checkedAtMs: number;
  message: string;
}

export class SelfHostedGpuAdapter implements VideoProviderAdapter {
  readonly providerId = 'self-hosted';
  readonly isFree = true;
  readonly requiresBilling = false;

  private readonly probeCache = new Map<string, SelfHostedProbeEntry>();
  private readonly cooldownMap = new Map<string, { untilMs: number; message: string; status: 'busy' | 'quota_exhausted' }>();

  clearCooldown() {
    this.cooldownMap.clear();
  }

  getConfiguredUrl(modelId: string): string | undefined {
    const envVar = MODEL_ENV_MAP[modelId];
    if (!envVar) return undefined;
    const value = process.env[envVar]?.trim();
    if (!value || !isSafeRemoteUrl(value)) return undefined;
    return value;
  }

  async verifyLiveHealth(): Promise<void> {
    const now = Date.now();
    await Promise.all(
      Object.keys(MODEL_ENV_MAP).map(async (modelId) => {
        const url = this.getConfiguredUrl(modelId);
        if (!url) {
          this.probeCache.delete(modelId);
          return;
        }
        try {
          const parsed = new URL(url);
          const healthUrl = `${parsed.origin}/health`;
          let res = await fetch(healthUrl, {
            method: 'GET',
            signal: AbortSignal.timeout(4000),
          }).catch(() => null);
          if (!res || res.status === 404) {
            res = await fetch(url, {
              method: 'HEAD',
              signal: AbortSignal.timeout(4000),
            }).catch(() => null);
          }
          if (res && res.status < 500) {
            this.probeCache.set(modelId, {
              url,
              reachable: true,
              checkedAtMs: now,
              message: `Self-hosted free GPU worker verified reachable (${res.status}).`,
            });
          } else {
            this.probeCache.set(modelId, {
              url,
              reachable: false,
              checkedAtMs: now,
              message: `Self-hosted GPU endpoint ${parsed.host} returned ${res ? res.status : 'no response'}.`,
            });
          }
        } catch {
          this.probeCache.set(modelId, {
            url,
            reachable: false,
            checkedAtMs: now,
            message: 'Unable to reach configured self-hosted free GPU URL.',
          });
        }
      })
    );
  }

  checkHealth(modelId?: string): ProviderHealthCheck {
    const inspectModels = modelId ? [modelId] : Object.keys(MODEL_ENV_MAP);
    const configuredModels = inspectModels.filter((id) => Boolean(this.getConfiguredUrl(id)));

    if (configuredModels.length === 0) {
      return {
        configured: false,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'configuration_required',
        message: modelId
          ? `No free self-hosted GPU URL configured for ${modelId} (${MODEL_ENV_MAP[modelId] ?? 'URL'}).`
          : 'No free self-hosted GPU URLs configured (WAN_API_URL, LTX_API_URL, HUNYUAN_API_URL, COGVIDEO_API_URL). Works with free Google Colab or Kaggle notebooks.',
      };
    }

    let latestChecked = 0;
    let verifiedCount = 0;
    let reachableCount = 0;
    let cooldownEntry: { retryAfterSeconds: number; untilMs: number; message: string; status: 'busy' | 'quota_exhausted' } | null = null;

    for (const id of configuredModels) {
      const cd = this.cooldownMap.get(id);
      if (cd) {
        const rem = cd.untilMs - Date.now();
        if (rem > 0) {
          cooldownEntry = {
            retryAfterSeconds: Math.max(1, Math.ceil(rem / 1000)),
            untilMs: cd.untilMs,
            message: cd.message,
            status: cd.status,
          };
        } else {
          this.cooldownMap.delete(id);
        }
      }
      const probe = this.probeCache.get(id);
      const url = this.getConfiguredUrl(id);
      if (probe && probe.url === url) {
        verifiedCount += 1;
        latestChecked = Math.max(latestChecked, probe.checkedAtMs);
        if (probe.reachable) reachableCount += 1;
      }
    }

    const lastCheckedAt = latestChecked > 0 ? new Date(latestChecked).toISOString() : null;

    if (cooldownEntry && reachableCount === 0) {
      return {
        configured: true,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: cooldownEntry.status,
        retryAfterSeconds: cooldownEntry.retryAfterSeconds,
        cooldownUntil: new Date(cooldownEntry.untilMs).toISOString(),
        lastCheckedAt,
        message: cooldownEntry.message,
      };
    }

    if (verifiedCount === 0) {
      return {
        configured: true,
        operational: false,
        verified: false,
        isFree: true,
        requiresBilling: false,
        status: 'busy',
        lastCheckedAt,
        message: 'Verifying configured self-hosted free GPU worker health...',
      };
    }

    if (reachableCount > 0) {
      return {
        configured: true,
        operational: true,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'operational',
        lastCheckedAt,
        message: `Self-hosted free open-source GPU worker verified reachable (${reachableCount}/${configuredModels.length}).`,
      };
    }

    return {
      configured: true,
      operational: false,
      verified: true,
      isFree: true,
      requiresBilling: false,
      status: 'offline',
      lastCheckedAt,
      message:
        this.probeCache.get(configuredModels[0])?.message ||
        'Self-hosted free GPU endpoint is currently offline or sleeping.',
    };
  }

  async generateVideo(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const endpoint = this.getConfiguredUrl(request.modelId);
    if (!endpoint) {
      throw new ProviderFailureError(
        'unsupported',
        `No self-hosted free GPU endpoint configured for ${request.modelId}.`,
        this.providerId
      );
    }

    const existingCooldown = this.cooldownMap.get(request.modelId);
    if (existingCooldown && existingCooldown.untilMs > Date.now()) {
      const retrySec = Math.max(1, Math.ceil((existingCooldown.untilMs - Date.now()) / 1000));
      throw new ProviderFailureError(
        existingCooldown.status,
        existingCooldown.message,
        this.providerId,
        retrySec
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300000);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'video/mp4',
    };
    const authToken = process.env.SELF_HOSTED_AUTH_TOKEN?.trim();
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: request.modelId,
          mode: request.mode,
          prompt: request.prompt,
          resolution: request.resolution,
          aspect_ratio: request.aspectRatio,
          duration_seconds: request.durationSeconds,
          image_base64: request.imageBytes ? request.imageBytes.toString('base64') : undefined,
          image_mime_type: request.imageMimeType,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        const retrySec = parseRetryAfterSeconds(response.headers, text);
        if (response.status === 429) {
          const sec = retrySec ?? 30;
          const msg = `Self-hosted free GPU worker rate limited (429).`;
          this.cooldownMap.set(request.modelId, {
            untilMs: Date.now() + sec * 1000,
            message: msg,
            status: 'quota_exhausted',
          });
          throw new ProviderFailureError('rate_limited', msg, this.providerId, sec);
        }
        if (response.status === 503) {
          const sec = retrySec ?? 20;
          const msg = `Self-hosted free GPU worker is currently busy (503).`;
          this.cooldownMap.set(request.modelId, {
            untilMs: Date.now() + sec * 1000,
            message: msg,
            status: 'busy',
          });
          throw new ProviderFailureError('busy', msg, this.providerId, sec);
        }
        throw new ProviderFailureError(
          'provider_offline',
          `Self-hosted GPU server error (${response.status}): ${text.slice(0, 180)}`,
          this.providerId
        );
      }

      const contentType = response.headers.get('content-type') || 'video/mp4';
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1024) {
        throw new ProviderFailureError(
          'provider_offline',
          'Self-hosted GPU endpoint returned an empty video payload.',
          this.providerId
        );
      }

      this.cooldownMap.delete(request.modelId);
      return {
        videoBuffer: buffer,
        mimeType: contentType.includes('video') ? contentType : 'video/mp4',
        actualResolution: request.resolution,
        providerId: this.providerId,
      };
    } catch (err) {
      if (err instanceof ProviderFailureError) throw err;
      const isTimeout =
        err instanceof Error &&
        (err.name === 'AbortError' || err.name === 'TimeoutError' || err.message.toLowerCase().includes('timeout'));
      throw new ProviderFailureError(
        isTimeout ? 'timeout' : 'provider_offline',
        isTimeout
          ? 'Self-hosted free GPU worker timed out.'
          : `Unable to reach self-hosted free GPU worker: ${err instanceof Error ? err.message : 'offline'}`,
        this.providerId,
        isTimeout ? 20 : undefined
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

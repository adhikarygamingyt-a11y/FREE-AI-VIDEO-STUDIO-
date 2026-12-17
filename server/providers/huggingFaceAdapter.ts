import {
  getCachedHfTokenValidation,
  getConfiguredHfToken,
  parseRetryAfterSeconds,
  verifyHfTokenLive,
} from './hfTokenValidator';
import {
  ProviderFailureError,
  type ProviderGenerationRequest,
  type ProviderGenerationResult,
  type ProviderHealthCheck,
  type VideoProviderAdapter,
} from './types';

const HF_MODEL_REPOS: Record<string, string> = {
  'wan-2.1': 'Wan-AI/Wan2.1-T2V-14B',
  'hunyuan-video': 'tencent/HunyuanVideo',
  'ltx-video': 'Lightricks/LTX-Video',
  'cogvideox-5b': 'THUDM/CogVideoX-5b',
};

const HF_I2V_REPOS: Record<string, string> = {
  'wan-2.1': 'Wan-AI/Wan2.1-I2V-14B-720P',
  'ltx-video': 'Lightricks/LTX-Video',
  'cogvideox-5b': 'THUDM/CogVideoX-5b-I2V',
};

interface EndpointProbeEntry {
  available: boolean;
  checkedAtMs: number;
  message: string;
}

export class HuggingFaceVideoAdapter implements VideoProviderAdapter {
  readonly providerId = 'huggingface';
  readonly isFree = true;
  readonly requiresBilling = false;

  private readonly endpointCache = new Map<string, EndpointProbeEntry>();
  private cooldownUntilMs = 0;
  private cooldownStatus: 'busy' | 'quota_exhausted' = 'quota_exhausted';
  private cooldownMessage: string | null = null;

  clearCooldown() {
    this.cooldownUntilMs = 0;
    this.cooldownMessage = null;
  }

  private setCooldown(seconds: number, status: 'busy' | 'quota_exhausted', message: string) {
    const safeSec = Math.max(5, Math.min(1800, Math.ceil(seconds)));
    this.cooldownUntilMs = Date.now() + safeSec * 1000;
    this.cooldownStatus = status;
    this.cooldownMessage = message;
  }

  async verifyLiveHealth(): Promise<void> {
    const token = getConfiguredHfToken();
    const tokenRes = await verifyHfTokenLive({ force: true });
    if (!token || !tokenRes.valid) return;

    const now = Date.now();
    await Promise.all(
      Object.entries(HF_MODEL_REPOS).map(async ([modelId, repo]) => {
        try {
          const res = await fetch(`https://huggingface.co/api/models/${repo}?expand[]=inferenceProviderMapping`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4500),
          });
          if (!res.ok) {
            this.endpointCache.set(modelId, {
              available: false,
              checkedAtMs: now,
              message: `${repo} metadata unreachable (${res.status}).`,
            });
            return;
          }
          const json = (await res.json()) as {
            inferenceProviderMapping?: Array<{ provider?: string; status?: string }> | Record<string, unknown>;
          };
          const mapping = json.inferenceProviderMapping;
          let hasLiveInference = false;
          if (Array.isArray(mapping)) {
            hasLiveInference = mapping.some((m) => m.status === 'live' || m.status === 'staging');
          } else if (mapping && typeof mapping === 'object') {
            hasLiveInference = Object.keys(mapping).length > 0;
          }
          this.endpointCache.set(modelId, {
            available: hasLiveInference,
            checkedAtMs: now,
            message: hasLiveInference
              ? `HF Inference endpoint verified for ${repo}.`
              : `${repo} does not currently have an active free serverless HF Inference provider.`,
          });
        } catch {
          this.endpointCache.set(modelId, {
            available: false,
            checkedAtMs: now,
            message: `Network error checking HF serverless availability for ${repo}.`,
          });
        }
      })
    );
  }

  checkHealth(modelId?: string): ProviderHealthCheck {
    const token = getConfiguredHfToken();
    if (!token) {
      return {
        configured: false,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'api_key_required',
        message:
          'Add a free Hugging Face account token (HF_TOKEN, no billing or credit card required) in Settings > Secrets for HF Inference API access.',
      };
    }

    const tokenState = getCachedHfTokenValidation();
    if (tokenState.status === 'invalid') {
      return {
        configured: false,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'api_key_required',
        lastCheckedAt: tokenState.checkedAtMs > 0 ? new Date(tokenState.checkedAtMs).toISOString() : null,
        message: tokenState.reason || 'Configured HF_TOKEN failed Hugging Face authentication.',
      };
    }

    if (tokenState.status === 'unchecked') {
      return {
        configured: true,
        operational: false,
        verified: false,
        isFree: true,
        requiresBilling: false,
        status: 'busy',
        message: 'Verifying HF_TOKEN and serverless model availability with Hugging Face...',
      };
    }

    if (tokenState.status === 'offline') {
      return {
        configured: true,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'offline',
        lastCheckedAt: tokenState.checkedAtMs > 0 ? new Date(tokenState.checkedAtMs).toISOString() : null,
        message: tokenState.reason || 'Hugging Face API unreachable during health probe.',
      };
    }

    const remainingMs = this.cooldownUntilMs - Date.now();
    if (remainingMs > 0) {
      const retrySec = Math.max(1, Math.ceil(remainingMs / 1000));
      return {
        configured: true,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: this.cooldownStatus,
        retryAfterSeconds: retrySec,
        cooldownUntil: new Date(this.cooldownUntilMs).toISOString(),
        lastCheckedAt: new Date(tokenState.checkedAtMs).toISOString(),
        message:
          this.cooldownMessage ||
          `Hugging Face free inference cooldown active (${retrySec}s remaining).`,
      };
    }

    if (modelId) {
      const ep = this.endpointCache.get(modelId);
      if (!ep) {
        return {
          configured: true,
          operational: false,
          verified: false,
          isFree: true,
          requiresBilling: false,
          status: 'busy',
          lastCheckedAt: new Date(tokenState.checkedAtMs).toISOString(),
          message: `Verifying Hugging Face serverless inference endpoint for ${modelId}...`,
        };
      }
      if (!ep.available) {
        return {
          configured: true,
          operational: false,
          verified: true,
          isFree: true,
          requiresBilling: false,
          status: 'offline',
          lastCheckedAt: new Date(ep.checkedAtMs).toISOString(),
          message: ep.message,
        };
      }
    } else if (this.endpointCache.size > 0) {
      const anyAvailable = Array.from(this.endpointCache.values()).some((v) => v.available);
      if (!anyAvailable) {
        return {
          configured: true,
          operational: false,
          verified: true,
          isFree: true,
          requiresBilling: false,
          status: 'offline',
          lastCheckedAt: new Date(tokenState.checkedAtMs).toISOString(),
          message:
            'HF_TOKEN verified, but upstream open-source video models do not currently expose free serverless router endpoints.',
        };
      }
    }

    return {
      configured: true,
      operational: true,
      verified: true,
      isFree: true,
      requiresBilling: false,
      status: 'free_quota_available',
      lastCheckedAt: new Date(tokenState.checkedAtMs).toISOString(),
      message: `HF_TOKEN verified (${tokenState.username ?? 'account'}) — serverless free inference endpoint online.`,
    };
  }

  async generateVideo(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const token = getConfiguredHfToken();
    if (!token) {
      throw new ProviderFailureError(
        'api_key_required',
        'Hugging Face Inference requires a free HF_TOKEN (no credit card required) in Settings > Secrets.',
        this.providerId
      );
    }

    const tokenCheck = await verifyHfTokenLive();
    if (!tokenCheck.valid) {
      throw new ProviderFailureError(
        tokenCheck.status === 'invalid' ? 'api_key_required' : 'provider_offline',
        tokenCheck.reason || 'Configured HF_TOKEN could not be validated with Hugging Face.',
        this.providerId
      );
    }

    const repo =
      request.mode === 'image-to-video'
        ? HF_I2V_REPOS[request.modelId] ?? HF_MODEL_REPOS[request.modelId]
        : HF_MODEL_REPOS[request.modelId];

    if (!repo) {
      throw new ProviderFailureError(
        'unsupported',
        `No Hugging Face model repository mapped for ${request.modelId}.`,
        this.providerId
      );
    }

    const remainingMs = this.cooldownUntilMs - Date.now();
    if (remainingMs > 0) {
      const retrySec = Math.max(1, Math.ceil(remainingMs / 1000));
      throw new ProviderFailureError(
        this.cooldownStatus,
        this.cooldownMessage || `Hugging Face free inference is in cooldown (${retrySec}s).`,
        this.providerId,
        retrySec
      );
    }

    const endpoint = `https://router.huggingface.co/hf-inference/models/${repo}`;
    const dimensions =
      request.aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : request.aspectRatio === '1:1'
        ? { width: 720, height: 720 }
        : { width: 1280, height: 720 };

    const bodyPayload: Record<string, unknown> = {
      inputs: request.prompt,
      parameters: {
        num_frames: Math.min(121, Math.max(25, request.durationSeconds * 16)),
        width: dimensions.width,
        height: dimensions.height,
        guidance_scale: 6.5,
        num_inference_steps: 35,
      },
    };

    if (request.mode === 'image-to-video' && request.imageBytes) {
      bodyPayload.image = request.imageBytes.toString('base64');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 210000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'video/mp4',
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const retrySec = parseRetryAfterSeconds(response.headers, errBody);
        if (response.status === 401 || response.status === 403) {
          throw new ProviderFailureError(
            'api_key_required',
            'Hugging Face token lacks Inference API permission or is invalid.',
            this.providerId
          );
        }
        if (response.status === 402) {
          const sec = retrySec ?? 300;
          const msg = 'Hugging Face free monthly inference credits have been exhausted.';
          this.setCooldown(sec, 'quota_exhausted', msg);
          throw new ProviderFailureError('quota_exhausted', msg, this.providerId, sec);
        }
        if (response.status === 429) {
          const sec = retrySec ?? 45;
          const msg = `Hugging Face free inference rate limit reached (HTTP 429).`;
          this.setCooldown(sec, 'quota_exhausted', msg);
          throw new ProviderFailureError('rate_limited', msg, this.providerId, sec);
        }
        if (response.status === 503) {
          const sec = retrySec ?? 25;
          const msg = `Hugging Face inference model ${repo} is warming up or busy (503).`;
          this.setCooldown(sec, 'busy', msg);
          throw new ProviderFailureError('busy', msg, this.providerId, sec);
        }
        if (response.status === 404 || response.status === 502 || response.status === 504) {
          this.endpointCache.set(request.modelId, {
            available: false,
            checkedAtMs: Date.now(),
            message: `${repo} returned HTTP ${response.status} on HF serverless router.`,
          });
          throw new ProviderFailureError(
            'provider_offline',
            `${repo} does not have an active free serverless endpoint right now (${response.status}).`,
            this.providerId
          );
        }
        throw new ProviderFailureError(
          'provider_offline',
          `Hugging Face Inference failed (${response.status}): ${errBody.slice(0, 180)}`,
          this.providerId
        );
      }

      const contentType = response.headers.get('content-type') || 'video/mp4';
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1024) {
        throw new ProviderFailureError(
          'provider_offline',
          'Free inference provider returned an empty or invalid video payload.',
          this.providerId
        );
      }

      this.clearCooldown();
      return {
        videoBuffer: buffer,
        mimeType: contentType.includes('video') ? contentType : 'video/mp4',
        actualResolution: '720p',
        providerId: this.providerId,
        providerMeta: { repo },
      };
    } catch (err) {
      if (err instanceof ProviderFailureError) throw err;
      const isTimeout =
        err instanceof Error &&
        (err.name === 'AbortError' || err.name === 'TimeoutError' || err.message.toLowerCase().includes('timeout'));
      throw new ProviderFailureError(
        isTimeout ? 'timeout' : 'provider_offline',
        isTimeout
          ? `Hugging Face serverless request timed out for ${repo}.`
          : `Hugging Face inference unreachable: ${err instanceof Error ? err.message : 'offline'}`,
        this.providerId,
        isTimeout ? 20 : undefined
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

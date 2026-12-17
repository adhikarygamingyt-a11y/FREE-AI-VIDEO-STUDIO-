import crypto from 'crypto';
import type { GenerationMode } from '../../src/types/studio';
import {
  getConfiguredHfToken,
  getCachedHfTokenValidation,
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

export type GradioPayloadFormat =
  | 'ltx-distilled'
  | 'ltx-distilled-14'
  | 'ltx-upsampler'
  | 'wan-t2v'
  | 'wan-fast'
  | 'cogvideox'
  | 'hunyuan-15';

export interface SpaceModelRoute {
  spaceId: string;
  host: string;
  apiName: string;
  payloadFormat: GradioPayloadFormat;
  supportsT2V: boolean;
  supportsI2V: boolean;
}

export type SpaceRouteMap = Record<
  string,
  { t2v?: SpaceModelRoute[]; i2v?: SpaceModelRoute[] }
>;

export const PRIMARY_SPACE_ROUTES: SpaceRouteMap = {
  'ltx-video': {
    t2v: [
      {
        spaceId: 'Lightricks/ltx-video-distilled',
        host: 'https://lightricks-ltx-video-distilled.hf.space',
        apiName: 'text_to_video',
        payloadFormat: 'ltx-distilled',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
    i2v: [
      {
        spaceId: 'Lightricks/ltx-video-distilled',
        host: 'https://lightricks-ltx-video-distilled.hf.space',
        apiName: 'image_to_video',
        payloadFormat: 'ltx-distilled',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
  },
  'wan-2.1': {
    t2v: [
      {
        spaceId: 'fffiloni/Wan2.1',
        host: 'https://fffiloni-wan2-1.hf.space',
        apiName: 'infer',
        payloadFormat: 'wan-t2v',
        supportsT2V: true,
        supportsI2V: false,
      },
    ],
    i2v: [
      {
        spaceId: 'multimodalart/wan2-1-fast',
        host: 'https://multimodalart-wan2-1-fast.hf.space',
        apiName: 'generate_video',
        payloadFormat: 'wan-fast',
        supportsT2V: false,
        supportsI2V: true,
      },
    ],
  },
  'cogvideox-5b': {
    t2v: [
      {
        spaceId: 'zai-org/CogVideoX-5B-Space',
        host: 'https://zai-org-cogvideox-5b-space.hf.space',
        apiName: 'generate',
        payloadFormat: 'cogvideox',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
    i2v: [
      {
        spaceId: 'zai-org/CogVideoX-5B-Space',
        host: 'https://zai-org-cogvideox-5b-space.hf.space',
        apiName: 'generate',
        payloadFormat: 'cogvideox',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
  },
  'hunyuan-video': {
    t2v: [
      {
        spaceId: 'multimodalart/Hunyuan-Video-1-5',
        host: 'https://multimodalart-hunyuan-video-1-5.hf.space',
        apiName: 'generate',
        payloadFormat: 'hunyuan-15',
        supportsT2V: true,
        supportsI2V: false,
      },
    ],
  },
};

export const MIRROR_SPACE_ROUTES: SpaceRouteMap = {
  'ltx-video': {
    t2v: [
      {
        spaceId: 'DeepRat/LTX-Video-ZeroGPU-Optimized',
        host: 'https://deeprat-ltx-video-zerogpu-optimized.hf.space',
        apiName: 'text_to_video',
        payloadFormat: 'ltx-distilled-14',
        supportsT2V: true,
        supportsI2V: true,
      },
      {
        spaceId: 'Upsampler/ltx-video',
        host: 'https://upsampler-ltx-video.hf.space',
        apiName: 'generate_video',
        payloadFormat: 'ltx-upsampler',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
    i2v: [
      {
        spaceId: 'DeepRat/LTX-Video-ZeroGPU-Optimized',
        host: 'https://deeprat-ltx-video-zerogpu-optimized.hf.space',
        apiName: 'image_to_video',
        payloadFormat: 'ltx-distilled-14',
        supportsT2V: true,
        supportsI2V: true,
      },
      {
        spaceId: 'Upsampler/ltx-video',
        host: 'https://upsampler-ltx-video.hf.space',
        apiName: 'generate_video',
        payloadFormat: 'ltx-upsampler',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
  },
  'wan-2.1': {
    i2v: [
      {
        spaceId: 'multimodalart/wan2-1-fast',
        host: 'https://multimodalart-wan2-1-fast.hf.space',
        apiName: 'generate_video',
        payloadFormat: 'wan-fast',
        supportsT2V: false,
        supportsI2V: true,
      },
    ],
  },
  'cogvideox-5b': {
    t2v: [
      {
        spaceId: 'zai-org/CogVideoX-5B-Space',
        host: 'https://zai-org-cogvideox-5b-space.hf.space',
        apiName: 'generate',
        payloadFormat: 'cogvideox',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
    i2v: [
      {
        spaceId: 'zai-org/CogVideoX-5B-Space',
        host: 'https://zai-org-cogvideox-5b-space.hf.space',
        apiName: 'generate',
        payloadFormat: 'cogvideox',
        supportsT2V: true,
        supportsI2V: true,
      },
    ],
  },
  'hunyuan-video': {
    t2v: [
      {
        spaceId: 'multimodalart/Hunyuan-Video-1-5',
        host: 'https://multimodalart-hunyuan-video-1-5.hf.space',
        apiName: 'generate',
        payloadFormat: 'hunyuan-15',
        supportsT2V: true,
        supportsI2V: false,
      },
    ],
  },
};

interface SpaceHealthCacheEntry {
  running: boolean;
  checkedAtMs: number;
  stage?: string;
}

interface SpaceCooldownEntry {
  untilMs: number;
  status: 'busy' | 'quota_exhausted';
  message: string;
}

export class HuggingFaceSpacesAdapter implements VideoProviderAdapter {
  readonly providerId: string;
  readonly isFree = true;
  readonly requiresBilling = false;

  private readonly routes: SpaceRouteMap;
  private readonly label: string;
  private readonly spaceCache = new Map<string, SpaceHealthCacheEntry>();
  private readonly spaceCooldowns = new Map<string, SpaceCooldownEntry>();

  constructor(options?: {
    providerId?: string;
    label?: string;
    routes?: SpaceRouteMap;
  }) {
    this.providerId = options?.providerId ?? 'huggingface-spaces';
    this.label =
      options?.label ??
      (this.providerId === 'huggingface-spaces-mirror'
        ? 'Community Mirror Free ZeroGPU Spaces'
        : 'Hugging Face Free ZeroGPU Spaces');
    this.routes = options?.routes ?? PRIMARY_SPACE_ROUTES;
  }

  clearCooldown(spaceId?: string) {
    if (spaceId) {
      this.spaceCooldowns.delete(spaceId);
      return;
    }
    this.spaceCooldowns.clear();
  }

  setSpaceCooldown(
    spaceId: string,
    retryAfterSeconds: number,
    status: 'busy' | 'quota_exhausted',
    message: string
  ) {
    const safeSec = Math.max(5, Math.min(1800, Math.ceil(retryAfterSeconds)));
    this.spaceCooldowns.set(spaceId, {
      untilMs: Date.now() + safeSec * 1000,
      status,
      message,
    });
  }

  private getActiveCooldown(spaceId: string): (SpaceCooldownEntry & { retryAfterSeconds: number }) | undefined {
    const entry = this.spaceCooldowns.get(spaceId);
    if (!entry) return undefined;
    const remainingMs = entry.untilMs - Date.now();
    if (remainingMs <= 0) {
      this.spaceCooldowns.delete(spaceId);
      return undefined;
    }
    return {
      ...entry,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  supportsModel(modelId: string, mode?: GenerationMode): boolean {
    const entry = this.routes[modelId];
    if (!entry) return false;
    if (!mode || mode === 'video-to-video') {
      return Boolean((entry.t2v && entry.t2v.length > 0) || (entry.i2v && entry.i2v.length > 0));
    }
    return mode === 'text-to-video'
      ? Boolean(entry.t2v && entry.t2v.length > 0)
      : Boolean(entry.i2v && entry.i2v.length > 0);
  }

  private getCandidateRoutes(modelId: string, mode: GenerationMode): SpaceModelRoute[] {
    const entry = this.routes[modelId];
    if (!entry) return [];
    return (mode === 'image-to-video' ? entry.i2v : entry.t2v) ?? [];
  }

  private getAllDistinctRoutes(): SpaceModelRoute[] {
    const map = new Map<string, SpaceModelRoute>();
    for (const entry of Object.values(this.routes)) {
      for (const route of [...(entry.t2v ?? []), ...(entry.i2v ?? [])]) {
        map.set(route.spaceId, route);
      }
    }
    return Array.from(map.values());
  }

  async verifyLiveHealth(): Promise<void> {
    await this.refreshLiveSpaceStates();
  }

  async refreshLiveSpaceStates(force = false): Promise<void> {
    const now = Date.now();
    const tokenPromise = getConfiguredHfToken() ? verifyHfTokenLive({ force }) : Promise.resolve(null);
    const routes = this.getAllDistinctRoutes();

    await Promise.all([
      tokenPromise,
      ...routes.map(async (route) => {
        const cached = this.spaceCache.get(route.spaceId);
        if (!force && cached && now - cached.checkedAtMs < 45_000) return;
        try {
          const res = await fetch(`https://huggingface.co/api/spaces/${route.spaceId}`, {
            signal: AbortSignal.timeout(4500),
          });
          if (!res.ok) {
            this.spaceCache.set(route.spaceId, {
              running: false,
              checkedAtMs: now,
              stage: `HTTP_${res.status}`,
            });
            return;
          }
          const json = (await res.json()) as { runtime?: { stage?: string } };
          const stage = json.runtime?.stage ?? 'UNKNOWN';
          this.spaceCache.set(route.spaceId, {
            running: stage === 'RUNNING',
            checkedAtMs: now,
            stage,
          });
        } catch {
          this.spaceCache.set(route.spaceId, {
            running: false,
            checkedAtMs: now,
            stage: 'UNREACHABLE',
          });
        }
      }),
    ]);
  }

  checkHealth(modelId?: string, mode: GenerationMode = 'text-to-video'): ProviderHealthCheck {
    const token = getConfiguredHfToken();
    const tokenValidation = getCachedHfTokenValidation();
    const validTokenAvailable = Boolean(token && tokenValidation.status !== 'invalid');

    if (modelId && !this.supportsModel(modelId, mode)) {
      return {
        configured: false,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'configuration_required',
        message: `${modelId} has no Space configured on ${this.label} for ${mode}.`,
      };
    }

    const routesToInspect = modelId
      ? this.getCandidateRoutes(modelId, mode)
      : this.getAllDistinctRoutes();

    let latestCheckedMs = 0;
    let verifiedCount = 0;
    let runningVerifiedCount = 0;
    let offlineCount = 0;
    const cooldowns: Array<SpaceCooldownEntry & { retryAfterSeconds: number; spaceId: string }> = [];

    for (const route of routesToInspect) {
      const cd = this.getActiveCooldown(route.spaceId);
      if (cd) {
        cooldowns.push({ ...cd, spaceId: route.spaceId });
      }
      const cached = this.spaceCache.get(route.spaceId);
      if (cached) {
        verifiedCount += 1;
        latestCheckedMs = Math.max(latestCheckedMs, cached.checkedAtMs);
        if (cached.running) {
          runningVerifiedCount += 1;
        } else {
          offlineCount += 1;
        }
      }
    }

    const lastCheckedAt = latestCheckedMs > 0 ? new Date(latestCheckedMs).toISOString() : null;

    // Never report Free Quota Available unless an actual Space probe confirmed RUNNING state
    if (verifiedCount === 0) {
      return {
        configured: true,
        operational: false,
        verified: false,
        isFree: true,
        requiresBilling: false,
        status: 'busy',
        lastCheckedAt,
        message: `Verifying live ${this.label} availability before claiming free quota...`,
      };
    }

    const availableRoutes = routesToInspect.filter((route) => {
      const cached = this.spaceCache.get(route.spaceId);
      const cd = this.getActiveCooldown(route.spaceId);
      return Boolean(cached?.running && !cd);
    });

    if (availableRoutes.length > 0) {
      return {
        configured: true,
        operational: true,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'free_quota_available',
        lastCheckedAt,
        message: validTokenAvailable
          ? `${this.label} verified online (${availableRoutes.length}/${routesToInspect.length} Space route(s) ready; HF_TOKEN validated, subject to free ZeroGPU quota).`
          : tokenValidation.status === 'invalid'
          ? `${this.label} verified online using shared public ZeroGPU pool (configured HF_TOKEN failed authentication).`
          : `${this.label} verified online (${availableRoutes.length}/${routesToInspect.length} Space route(s) ready on shared free ZeroGPU queue).`,
      };
    }

    if (cooldowns.length > 0 && runningVerifiedCount > 0) {
      const shortest = cooldowns.reduce((min, cur) =>
        cur.retryAfterSeconds < min.retryAfterSeconds ? cur : min
      );
      const isQuota = cooldowns.some((c) => c.status === 'quota_exhausted');
      return {
        configured: true,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: isQuota ? 'quota_exhausted' : 'busy',
        retryAfterSeconds: shortest.retryAfterSeconds,
        cooldownUntil: new Date(shortest.untilMs).toISOString(),
        lastCheckedAt,
        message: shortest.message,
      };
    }

    if (offlineCount === routesToInspect.length) {
      return {
        configured: true,
        operational: false,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'offline',
        lastCheckedAt,
        message: `${this.label} endpoints reported offline/unreachable on last health check.`,
      };
    }

    return {
      configured: true,
      operational: false,
      verified: false,
      isFree: true,
      requiresBilling: false,
      status: 'busy',
      lastCheckedAt,
      message: `${this.label} is temporarily busy.`,
    };
  }

  private async resolveFnIndex(host: string, apiName: string, headers: Record<string, string>): Promise<number> {
    const configRes = await fetch(`${host}/config`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!configRes.ok) {
      if (configRes.status === 429) {
        const retrySec = parseRetryAfterSeconds(configRes.headers) ?? 30;
        throw new ProviderFailureError(
          'rate_limited',
          `Free Space ${host} rate limited (${configRes.status}).`,
          this.providerId,
          retrySec
        );
      }
      throw new ProviderFailureError(
        'provider_offline',
        `Free ZeroGPU Space ${host} did not respond (${configRes.status}).`,
        this.providerId
      );
    }
    const cfg = (await configRes.json()) as {
      dependencies?: Array<{ api_name?: string; id?: number }>;
    };
    const clean = apiName.replace(/^\//, '');
    const idx = (cfg.dependencies ?? []).findIndex((d) => (d.api_name ?? '').replace(/^\//, '') === clean);
    if (idx === -1) {
      throw new ProviderFailureError(
        'provider_offline',
        `Space endpoint /${clean} is currently unavailable on ${host}.`,
        this.providerId
      );
    }
    return idx;
  }

  private async uploadFileToGradio(
    host: string,
    imageBytes: Buffer,
    mimeType: string,
    headers: Record<string, string>
  ): Promise<Record<string, unknown>> {
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
    const form = new FormData();
    const blob = new Blob([new Uint8Array(imageBytes)], { type: mimeType });
    form.append('files', blob, `reference.${ext}`);

    const uploadRes = await fetch(`${host}/gradio_api/upload`, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    if (!uploadRes.ok) {
      throw new ProviderFailureError(
        uploadRes.status === 429 ? 'rate_limited' : 'provider_offline',
        `Failed to upload reference image to free Space (${uploadRes.status}).`,
        this.providerId,
        parseRetryAfterSeconds(uploadRes.headers)
      );
    }
    const uploadedPaths = (await uploadRes.json()) as string[];
    const remotePath = uploadedPaths?.[0];
    if (!remotePath) {
      throw new ProviderFailureError(
        'provider_offline',
        'Space file upload succeeded without returning a file path.',
        this.providerId
      );
    }
    return {
      path: remotePath,
      url: `${host}/gradio_api/file=${remotePath}`,
      orig_name: `reference.${ext}`,
      mime_type: mimeType,
      is_stream: false,
      meta: { _type: 'gradio.FileData' },
    };
  }

  private buildGradioPayload(
    route: SpaceModelRoute,
    mode: GenerationMode,
    request: ProviderGenerationRequest,
    uploadedImageData?: Record<string, unknown>
  ): unknown[] {
    const dims =
      request.aspectRatio === '9:16'
        ? { width: 512, height: 768 }
        : request.aspectRatio === '1:1'
        ? { width: 512, height: 512 }
        : { width: 704, height: 512 };

    const neg =
      'worst quality, inconsistent motion, blurry, jittery, distorted, watermark, deformed hands';
    const imgOrNull = mode === 'image-to-video' ? uploadedImageData ?? null : null;

    switch (route.payloadFormat) {
      case 'ltx-distilled': {
        const dur = Math.min(6, Math.max(2, request.durationSeconds));
        return [
          request.prompt,
          neg,
          imgOrNull,
          null,
          dims.height,
          dims.width,
          mode === 'image-to-video' ? 'image-to-video' : 'text-to-video',
          dur,
          9,
          42,
          true,
          1,
          true,
        ];
      }
      case 'ltx-distilled-14': {
        const dur = Math.min(8, Math.max(2, request.durationSeconds));
        return [
          request.prompt,
          neg,
          imgOrNull,
          null,
          dims.height,
          dims.width,
          mode === 'image-to-video' ? 'image-to-video' : 'text-to-video',
          dur,
          9,
          42,
          true,
          3,
          true,
          false,
        ];
      }
      case 'ltx-upsampler': {
        const dur = Math.min(8, Math.max(2, request.durationSeconds));
        return [
          imgOrNull,
          request.prompt,
          dur,
          false,
          42,
          true,
          dims.height,
          dims.width,
        ];
      }
      case 'wan-fast': {
        const dur = Math.min(3.4, Math.max(1.5, request.durationSeconds * 0.6));
        return [
          uploadedImageData ?? null,
          request.prompt,
          dims.height,
          dims.width,
          neg,
          dur,
          1,
          4,
          42,
          true,
        ];
      }
      case 'wan-t2v':
        return [request.prompt];
      case 'hunyuan-15':
        return [imgOrNull, request.prompt, 49, 6, 5, -1, 1, false];
      case 'cogvideox':
      default:
        return [request.prompt, imgOrNull, null, 0.8, -1, false, false];
    }
  }

  private extractVideoUrlFromGradioOutput(outputData: unknown[], host: string): string | undefined {
    for (const item of outputData) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj.url;
      if (typeof obj.path === 'string' && obj.path.endsWith('.mp4')) {
        return obj.path.startsWith('http') ? obj.path : `${host}/gradio_api/file=${obj.path}`;
      }
      if (obj.video && typeof obj.video === 'object') {
        const vid = obj.video as Record<string, unknown>;
        if (typeof vid.url === 'string' && vid.url.startsWith('http')) return vid.url;
        if (typeof vid.path === 'string') {
          return vid.path.startsWith('http') ? vid.path : `${host}/gradio_api/file=${vid.path}`;
        }
      }
    }
    return undefined;
  }

  private async runSingleSpaceRoute(
    route: SpaceModelRoute,
    request: ProviderGenerationRequest,
    authHeaders: Record<string, string>,
    hasValidToken: boolean
  ): Promise<ProviderGenerationResult> {
    let uploadedImage: Record<string, unknown> | undefined;
    if (request.mode === 'image-to-video') {
      if (!request.imageBytes || !request.imageMimeType) {
        throw new ProviderFailureError(
          'unsupported',
          'Reference image is required for Image-to-Video.',
          this.providerId
        );
      }
      uploadedImage = await this.uploadFileToGradio(
        route.host,
        request.imageBytes,
        request.imageMimeType,
        authHeaders
      );
    }

    const fnIndex = await this.resolveFnIndex(route.host, route.apiName, authHeaders);
    const sessionHash = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const data = this.buildGradioPayload(route, request.mode, request, uploadedImage);

    const joinRes = await fetch(`${route.host}/gradio_api/queue/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        data,
        fn_index: fnIndex,
        session_hash: sessionHash,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!joinRes.ok) {
      const txt = await joinRes.text().catch(() => '');
      const retrySec = parseRetryAfterSeconds(joinRes.headers, txt);
      if (joinRes.status === 401 || joinRes.status === 403) {
        throw new ProviderFailureError(
          'api_key_required',
          'Free Hugging Face token required for this Space. Set a valid free HF_TOKEN in Settings > Secrets.',
          this.providerId
        );
      }
      if (joinRes.status === 429) {
        const sec = retrySec ?? 45;
        this.setSpaceCooldown(
          route.spaceId,
          sec,
          'quota_exhausted',
          `Free Space ${route.spaceId} rate limited (HTTP 429). Retry in ~${sec}s.`
        );
        throw new ProviderFailureError(
          'rate_limited',
          `Free Space ${route.spaceId} queue rate limit reached (HTTP 429).`,
          this.providerId,
          sec
        );
      }
      if (joinRes.status === 503) {
        const sec = retrySec ?? 25;
        this.setSpaceCooldown(
          route.spaceId,
          sec,
          'busy',
          `Free Space ${route.spaceId} is currently busy (HTTP 503).`
        );
        throw new ProviderFailureError(
          'busy',
          `Free Space ${route.spaceId} is temporarily busy (503).`,
          this.providerId,
          sec
        );
      }
      throw new ProviderFailureError(
        'provider_offline',
        `Free Space queue rejected request (${joinRes.status}): ${txt.slice(0, 160)}`,
        this.providerId
      );
    }

    const sseRes = await fetch(
      `${route.host}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
      {
        headers: authHeaders,
        signal: AbortSignal.timeout(210000),
      }
    );
    if (!sseRes.ok || !sseRes.body) {
      const retrySec = parseRetryAfterSeconds(sseRes.headers);
      if (sseRes.status === 429) {
        const sec = retrySec ?? 45;
        this.setSpaceCooldown(
          route.spaceId,
          sec,
          'quota_exhausted',
          `Free Space ${route.spaceId} quota limit hit (HTTP 429).`
        );
        throw new ProviderFailureError(
          'rate_limited',
          `Free ZeroGPU Space stream rate limited (429).`,
          this.providerId,
          sec
        );
      }
      throw new ProviderFailureError(
        'provider_offline',
        `Free ZeroGPU Space stream failed (${sseRes.status}).`,
        this.providerId
      );
    }

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completedEvent: {
      success?: boolean;
      output?: { data?: unknown[]; error?: string | null };
      title?: string;
    } | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonPart = line.slice(5).trim();
        if (!jsonPart) continue;
        try {
          const parsed = JSON.parse(jsonPart) as {
            msg?: string;
            success?: boolean;
            output?: { data?: unknown[]; error?: string | null };
            title?: string;
          };
          if (parsed.msg === 'process_completed') {
            completedEvent = parsed;
            break;
          }
          if (parsed.msg === 'queue_full') {
            const busySec = 25;
            this.setSpaceCooldown(
              route.spaceId,
              busySec,
              'busy',
              `Free GPU queue on ${route.spaceId} is currently full.`
            );
            throw new ProviderFailureError(
              'busy',
              `Free GPU queue on ${route.spaceId} is currently full.`,
              this.providerId,
              busySec
            );
          }
        } catch (err) {
          if (err instanceof ProviderFailureError) throw err;
        }
      }
      if (completedEvent) break;
    }

    if (!completedEvent || !completedEvent.success) {
      const rawErr =
        completedEvent?.output?.error ||
        completedEvent?.title ||
        'Free ZeroGPU Space failed to produce video output.';
      const errText = String(rawErr);
      const lower = errText.toLowerCase();
      const parsedWait = parseRetryAfterSeconds(null, errText);

      if (
        lower.includes('zerogpu') ||
        lower.includes('quota') ||
        lower.includes('runs limit') ||
        lower.includes('exceeded') ||
        lower.includes('authenticate with a hugging face token')
      ) {
        const cooldownSec = parsedWait ?? 120;
        const msg = hasValidToken
          ? `Free ZeroGPU quota for ${route.spaceId} is temporarily exhausted (${cooldownSec}s cooldown).`
          : `Public ZeroGPU IP quota on ${route.spaceId} is exhausted (${cooldownSec}s cooldown).`;
        this.setSpaceCooldown(route.spaceId, cooldownSec, 'quota_exhausted', msg);
        throw new ProviderFailureError('quota_exhausted', msg, this.providerId, cooldownSec);
      }

      if (lower.includes('busy') || lower.includes('queue') || lower.includes('too many requests')) {
        const cooldownSec = parsedWait ?? 30;
        const msg = `Free Space ${route.spaceId} is currently busy.`;
        this.setSpaceCooldown(route.spaceId, cooldownSec, 'busy', msg);
        throw new ProviderFailureError('busy', msg, this.providerId, cooldownSec);
      }

      throw new ProviderFailureError(
        'provider_offline',
        `Free Space ${route.spaceId} returned an upstream error: ${errText.slice(0, 220)}`,
        this.providerId
      );
    }

    const outData = completedEvent.output?.data ?? [];
    const videoUrl = this.extractVideoUrlFromGradioOutput(outData, route.host);
    if (!videoUrl) {
      throw new ProviderFailureError(
        'provider_offline',
        `Free Space ${route.spaceId} completed without returning an MP4 video file.`,
        this.providerId
      );
    }

    const vidRes = await fetch(videoUrl, {
      headers: authHeaders,
      signal: AbortSignal.timeout(60000),
    });
    if (!vidRes.ok) {
      throw new ProviderFailureError(
        'provider_offline',
        `Failed to download MP4 video from free Space (${vidRes.status}).`,
        this.providerId
      );
    }

    const videoBuffer = Buffer.from(await vidRes.arrayBuffer());
    if (videoBuffer.length < 1024) {
      throw new ProviderFailureError(
        'provider_offline',
        'Downloaded video payload was empty or corrupted.',
        this.providerId
      );
    }

    this.spaceCooldowns.delete(route.spaceId);
    this.spaceCache.set(route.spaceId, {
      running: true,
      checkedAtMs: Date.now(),
      stage: 'RUNNING',
    });

    return {
      videoBuffer,
      mimeType: 'video/mp4',
      actualResolution: '720p',
      providerId: this.providerId,
      providerMeta: { spaceId: route.spaceId },
    };
  }

  async generateVideo(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const routes = this.getCandidateRoutes(request.modelId, request.mode);
    if (routes.length === 0) {
      throw new ProviderFailureError(
        'unsupported',
        `${request.modelId} does not have a free ZeroGPU Space configured on ${this.label} for ${request.mode}.`,
        this.providerId
      );
    }

    const token = getConfiguredHfToken();
    const tokenStatus = token ? await verifyHfTokenLive() : null;
    const hasValidToken = Boolean(token && tokenStatus?.valid);
    // Only attach Authorization when token passed validation so an invalid token doesn't cause spurious 401s on public Spaces
    const authHeaders: Record<string, string> = hasValidToken && token
      ? { Authorization: `Bearer ${token}` }
      : {};

    let lastErr: ProviderFailureError | null = null;
    for (const route of routes) {
      const cooldown = this.getActiveCooldown(route.spaceId);
      if (cooldown) {
        lastErr = new ProviderFailureError(
          cooldown.status,
          cooldown.message,
          this.providerId,
          cooldown.retryAfterSeconds
        );
        continue;
      }

      try {
        return await this.runSingleSpaceRoute(route, request, authHeaders, hasValidToken);
      } catch (err) {
        if (err instanceof ProviderFailureError) {
          lastErr = err;
          continue;
        }
        const isTimeout =
          err instanceof Error &&
          (err.name === 'AbortError' || err.name === 'TimeoutError' || err.message.toLowerCase().includes('timeout'));
        lastErr = new ProviderFailureError(
          isTimeout ? 'timeout' : 'provider_offline',
          err instanceof Error ? err.message : 'Space request failed.',
          this.providerId,
          isTimeout ? 20 : undefined
        );
      }
    }

    throw (
      lastErr ??
      new ProviderFailureError(
        'busy',
        `All Space routes on ${this.label} for ${request.modelId} are currently busy.`,
        this.providerId,
        30
      )
    );
  }
}

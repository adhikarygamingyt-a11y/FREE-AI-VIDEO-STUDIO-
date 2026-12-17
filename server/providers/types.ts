import type { AspectRatio, GenerationMode, ProviderStatus, VideoResolution } from '../../src/types/studio';

export type ProviderFailureCode =
  | 'quota_exhausted'
  | 'api_key_required'
  | 'billing_required'
  | 'provider_offline'
  | 'rate_limited'
  | 'busy'
  | 'timeout'
  | 'unsupported'
  | 'unknown';

export class ProviderFailureError extends Error {
  readonly code: ProviderFailureCode;
  readonly providerId: string;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ProviderFailureCode,
    message: string,
    providerId = 'unknown',
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ProviderFailureError';
    this.code = code;
    this.providerId = providerId;
    if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
      this.retryAfterSeconds = Math.ceil(retryAfterSeconds);
    }
  }
}

export interface ProviderGenerationRequest {
  generationId: string;
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  resolution: VideoResolution;
  aspectRatio: AspectRatio;
  durationSeconds: number;
  imageBytes?: Buffer;
  imageMimeType?: string;
}

export interface ProviderGenerationResult {
  videoBuffer: Buffer;
  mimeType: string;
  actualResolution: VideoResolution;
  providerId?: string;
  providerMeta?: Record<string, unknown>;
}

export interface ProviderHealthCheck {
  configured: boolean;
  operational: boolean;
  verified: boolean;
  isFree: boolean;
  requiresBilling: boolean;
  status: ProviderStatus;
  message: string;
  retryAfterSeconds?: number | null;
  cooldownUntil?: string | null;
  lastCheckedAt?: string | null;
}

export interface VideoProviderAdapter {
  readonly providerId: string;
  readonly isFree: boolean;
  readonly requiresBilling: boolean;
  checkHealth(modelId?: string, mode?: GenerationMode): ProviderHealthCheck;
  verifyLiveHealth?(): Promise<void>;
  clearCooldown?(): void;
  generateVideo(request: ProviderGenerationRequest): Promise<ProviderGenerationResult>;
}

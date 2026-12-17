import type { GenerationMode } from '../../src/types/studio';
import { GoogleVeoAdapter } from './veoAdapter';
import { HuggingFaceVideoAdapter } from './huggingFaceAdapter';
import {
  HuggingFaceSpacesAdapter,
  MIRROR_SPACE_ROUTES,
  PRIMARY_SPACE_ROUTES,
} from './huggingFaceSpacesAdapter';
import { SelfHostedGpuAdapter } from './selfHostedAdapter';
import type { ProviderHealthCheck, VideoProviderAdapter } from './types';

export class ProviderRegistry {
  private readonly veo = new GoogleVeoAdapter();
  private readonly huggingFaceSpaces = new HuggingFaceSpacesAdapter({
    providerId: 'huggingface-spaces',
    label: 'Hugging Face Primary Free ZeroGPU Spaces',
    routes: PRIMARY_SPACE_ROUTES,
  });
  private readonly huggingFaceSpacesMirror = new HuggingFaceSpacesAdapter({
    providerId: 'huggingface-spaces-mirror',
    label: 'Community Mirror Free ZeroGPU Spaces',
    routes: MIRROR_SPACE_ROUTES,
  });
  private readonly huggingFace = new HuggingFaceVideoAdapter();
  private readonly selfHosted = new SelfHostedGpuAdapter();

  private lastRefreshMs = 0;
  private inflightRefresh: Promise<void> | null = null;

  getAdapterForProvider(providerId: string): VideoProviderAdapter | undefined {
    switch (providerId) {
      case 'self-hosted':
        return this.selfHosted;
      case 'huggingface-spaces':
        return this.huggingFaceSpaces;
      case 'huggingface-spaces-mirror':
        return this.huggingFaceSpacesMirror;
      case 'huggingface':
        return this.huggingFace;
      case 'google-veo':
        return this.veo;
      default:
        return undefined;
    }
  }

  /**
   * Returns ordered FREE-ONLY provider adapters for a given open-source model and mode.
   * Never includes paid or billing-required providers (such as Google Veo).
   */
  getFreeProviderChainForModel(modelId: string, mode: GenerationMode): VideoProviderAdapter[] {
    if (modelId === 'google-veo') {
      return [];
    }
    const chain: VideoProviderAdapter[] = [];
    if (this.selfHosted.getConfiguredUrl(modelId)) {
      chain.push(this.selfHosted);
    }
    if (this.huggingFaceSpaces.supportsModel(modelId, mode)) {
      chain.push(this.huggingFaceSpaces);
    }
    if (this.huggingFaceSpacesMirror.supportsModel(modelId, mode)) {
      chain.push(this.huggingFaceSpacesMirror);
    }
    chain.push(this.huggingFace);
    return chain.filter((a) => a.isFree && !a.requiresBilling);
  }

  /**
   * Best primary adapter for UI status / initial routing. Never returns paid adapters.
   */
  resolveBestFreeAdapter(modelId: string, mode: GenerationMode = 'text-to-video'): VideoProviderAdapter | undefined {
    const chain = this.getFreeProviderChainForModel(modelId, mode);
    if (chain.length === 0) return undefined;
    for (const adapter of chain) {
      const h = adapter.checkHealth(modelId, mode);
      if (h.configured && h.verified && h.operational && h.isFree && !h.requiresBilling) {
        return adapter;
      }
    }
    return chain[0];
  }

  hasFreshProbe(maxAgeMs = 45_000): boolean {
    return this.lastRefreshMs > 0 && Date.now() - this.lastRefreshMs < maxAgeMs;
  }

  async refreshLiveProbes(force = false): Promise<void> {
    if (!force && this.hasFreshProbe(45_000)) {
      return;
    }
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }
    this.inflightRefresh = Promise.all([
      this.huggingFaceSpaces.refreshLiveSpaceStates(force),
      this.huggingFaceSpacesMirror.refreshLiveSpaceStates(force),
      this.huggingFace.verifyLiveHealth(),
      this.selfHosted.verifyLiveHealth(),
    ])
      .then(() => {
        this.lastRefreshMs = Date.now();
      })
      .finally(() => {
        this.inflightRefresh = null;
      });

    return this.inflightRefresh;
  }

  clearCooldown(providerId: string) {
    const adapter = this.getAdapterForProvider(providerId);
    adapter?.clearCooldown?.();
  }

  probeProvider(providerId: string, modelId?: string, mode?: GenerationMode): ProviderHealthCheck {
    const adapter = this.getAdapterForProvider(providerId);
    if (!adapter) {
      return {
        configured: false,
        operational: false,
        verified: false,
        isFree: true,
        requiresBilling: false,
        status: 'error',
        message: `Unknown provider adapter: ${providerId}`,
      };
    }
    return adapter.checkHealth(modelId, mode);
  }
}

export const providerRegistry = new ProviderRegistry();

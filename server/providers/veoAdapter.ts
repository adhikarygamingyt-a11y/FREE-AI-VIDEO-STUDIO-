import {
  ProviderFailureError,
  type ProviderGenerationRequest,
  type ProviderGenerationResult,
  type ProviderHealthCheck,
  type VideoProviderAdapter,
} from './types';

export function classifyVeoErrorMessage(rawMessage: string): {
  code: 'quota_exhausted' | 'billing_required' | 'api_key_required' | 'rate_limited' | 'provider_offline';
  userMessage: string;
} {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('billing') || lower.includes('payment') || lower.includes('credit card')) {
    return {
      code: 'billing_required',
      userMessage: 'This model requires a billing-enabled API key and is disabled under the 100% Free-Only policy.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      code: 'quota_exhausted',
      userMessage: 'Google Veo free quota has been exhausted. Please select another available free model.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('401') || lower.includes('403') || lower.includes('permission_denied')) {
    return {
      code: 'api_key_required',
      userMessage: 'Google Veo API key is invalid or unauthorized. Paid providers are disabled on this studio.',
    };
  }
  return {
    code: 'provider_offline',
    userMessage: 'Google Veo is unavailable and disabled under the 100% Free-Only policy.',
  };
}

/**
 * Google Veo Adapter — PERMANENTLY DISABLED under the 100% Free-Only / Zero-Billing Policy.
 * Kept as a guarded stub so no code path can accidentally invoke paid Google Cloud / Veo endpoints.
 */
export class GoogleVeoAdapter implements VideoProviderAdapter {
  readonly providerId = 'google-veo';
  readonly isFree = false;
  readonly requiresBilling = true;

  checkHealth(): ProviderHealthCheck {
    return {
      configured: false,
      operational: false,
      verified: true,
      isFree: false,
      requiresBilling: true,
      status: 'billing_required',
      message:
        'Disabled by 100% Free-Only Policy: Google Veo requires Google Cloud billing or paid API quota.',
    };
  }

  async generateVideo(_request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    throw new ProviderFailureError(
      'billing_required',
      'Google Veo is permanently disabled because it requires billing or paid API access. Switching to free open-source models (Wan 2.1, LTX-Video, CogVideoX).',
      this.providerId
    );
  }
}

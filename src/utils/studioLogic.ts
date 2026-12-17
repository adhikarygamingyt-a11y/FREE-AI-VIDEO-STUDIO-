import type {
  AiModelConfig,
  AspectRatio,
  CinematicStyleId,
  DurationCreditTier,
  GenerationMode,
  ModelProviderConfig,
  ModelStatus,
  ProviderStatus,
  SystemSettings,
  UserCredits,
  VideoResolution,
  VideoSceneRecord,
  VideoStylePreset,
} from '../types/studio';

export const DEVELOPER_BRANDING_TEXT = 'WEBSITE MADE BY ABIR ADHIKARY';
export const OFFICIAL_OWNER_EMAIL = 'adhikarygamingyt@gmail.com';
export const OWNER_STATUS_BADGE = 'OWNER — UNLIMITED ACCESS';

export const MAX_VIDEO_MINUTES = 20;
export const MAX_VIDEO_TAIL_SECONDS = 50;
export const MAX_VIDEO_DURATION_SECONDS = MAX_VIDEO_MINUTES * 60 + MAX_VIDEO_TAIL_SECONDS; // 1250s (20m 50s)
export const MAX_SINGLE_CLIP_SECONDS = 50;

export const SHORT_DURATION_PRESETS_SECONDS = [1, 2, 5, 10, 15, 20, 30, 45, 60] as const;
export const LONG_DURATION_PRESETS_SECONDS = [120, 180, 300, 600, 900, 1200] as const;
export const DURATION_PRESETS_SECONDS = [
  1,
  2,
  5,
  10,
  15,
  20,
  30,
  45,
  60,
  120,
  180,
  300,
  600,
  900,
  1200,
  MAX_VIDEO_DURATION_SECONDS,
] as const;

export const DEFAULT_DURATION_CREDIT_TIERS: DurationCreditTier[] = [
  { id: 'tier_1_5s', label: '1–5 seconds', minSeconds: 1, maxSeconds: 5, credits: 5 },
  { id: 'tier_6_10s', label: '6–10 seconds', minSeconds: 6, maxSeconds: 10, credits: 10 },
  { id: 'tier_11_20s', label: '11–20 seconds', minSeconds: 11, maxSeconds: 20, credits: 20 },
  { id: 'tier_21_30s', label: '21–30 seconds', minSeconds: 21, maxSeconds: 30, credits: 35 },
  { id: 'tier_31_45s', label: '31–45 seconds', minSeconds: 31, maxSeconds: 45, credits: 50 },
  { id: 'tier_46_60s', label: '46–60 seconds', minSeconds: 46, maxSeconds: 60, credits: 70 },
  { id: 'tier_1_2m', label: '1–2 minutes', minSeconds: 61, maxSeconds: 120, credits: 120 },
  { id: 'tier_2_3m', label: '2–3 minutes', minSeconds: 121, maxSeconds: 180, credits: 200 },
  { id: 'tier_3_5m', label: '3–5 minutes', minSeconds: 181, maxSeconds: 300, credits: 350 },
  { id: 'tier_5_10m', label: '5–10 minutes', minSeconds: 301, maxSeconds: 600, credits: 700 },
  { id: 'tier_10_15m', label: '10–15 minutes', minSeconds: 601, maxSeconds: 900, credits: 1200 },
  { id: 'tier_15_20m', label: '15–20+ minutes', minSeconds: 901, maxSeconds: 1250, credits: 2000 },
];

export function clampDurationSeconds(totalSeconds: number): number {
  if (!Number.isFinite(totalSeconds)) return 5;
  return Math.max(1, Math.min(MAX_VIDEO_DURATION_SECONDS, Math.round(totalSeconds)));
}

export function splitMinutesAndSeconds(totalSeconds: number): { minutes: number; seconds: number } {
  const clamped = clampDurationSeconds(totalSeconds);
  return {
    minutes: Math.floor(clamped / 60),
    seconds: clamped % 60,
  };
}

export function combineMinutesAndSeconds(minutes: number, seconds: number): number {
  const safeMin = Math.max(0, Math.min(MAX_VIDEO_MINUTES, Math.floor(Number.isFinite(minutes) ? minutes : 0)));
  const safeSec = Math.max(0, Math.min(59, Math.floor(Number.isFinite(seconds) ? seconds : 0)));
  return clampDurationSeconds(safeMin * 60 + safeSec);
}

export function formatDurationLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}

export const VIDEO_STYLES: VideoStylePreset[] = [
  {
    id: 'realistic-cinematic',
    label: 'Realistic Cinematic',
    description: 'Anamorphic 35mm depth, natural skin texture, filmic dynamic range, and motivated lighting.',
    promptDirective:
      '35mm anamorphic cinema film, realistic human facial details, natural body movement, physically accurate lighting and shadows, fine surface textures, smooth stabilized dolly camera motion, consistent temporal framing.',
  },
  {
    id: 'ultra-realistic',
    label: 'Ultra Realistic',
    description: 'Photorealistic optical clarity, lifelike anatomy, micro-detail textures, and real-world physics.',
    promptDirective:
      'photorealistic live-action footage, true-to-life skin pores and eyes, accurate physics and object contact, detailed natural environment, crisp natural daylight shadows, zero flicker, high temporal coherence.',
  },
  {
    id: 'anime',
    label: 'Anime',
    description: 'Theatrical Japanese cel animation with expressive keyframing and luminous background art.',
    promptDirective:
      'theatrical high-budget anime film sequence, clean expressive character linework, consistent character proportions across frames, hand-painted atmospheric skies, fluid 24fps sakuga motion.',
  },
  {
    id: '3d-animation',
    label: '3D Animation',
    description: 'Feature-grade physically based 3D rendering with subsurface scattering and smooth rig physics.',
    promptDirective:
      'feature-film 3D CGI animation, physically based materials, soft subsurface scattering, expressive character animation, global illumination, smooth cinematic crane camera movement.',
  },
  {
    id: 'cartoon',
    label: 'Cartoon',
    description: 'Stylized bold silhouettes, vibrant palette harmony, and crisp motion arcs.',
    promptDirective:
      'stylized high-craft 2D cartoon animation, clean silhouettes, vibrant cohesive palette, expressive squash-and-stretch timing, steady background layers.',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    description: 'Authentic observational framing, handheld cinema lens feel, and candid environmental lighting.',
    promptDirective:
      'observational documentary cinematography, natural unscripted motion, authentic ambient lighting, realistic environmental textures, 50mm prime lens perspective.',
  },
  {
    id: 'fantasy',
    label: 'Fantasy',
    description: 'Richly textured mythical worlds with grounded atmospheric fog, volumetric rays, and wardrobe detail.',
    promptDirective:
      'epic theatrical fantasy cinema, intricate fabric and metal textures, volumetric light beams, realistic atmospheric mist, grounded camera tracking shot, consistent character appearance.',
  },
  {
    id: 'sci-fi',
    label: 'Science Fiction',
    description: 'Tactile hard-surface architecture, atmospheric scale, and realistic optical reflections.',
    promptDirective:
      'large-format IMAX science-fiction cinema, realistic hard-surface metallic materials, physically accurate specular reflections, atmospheric depth, smooth tracking camera.',
  },
  {
    id: 'professional-commercial',
    label: 'Professional Commercial',
    description: 'Controlled studio rim lighting, macro material clarity, and high-precision camera sweeps.',
    promptDirective:
      'high-end commercial film production, precision studio rim lighting, razor-sharp product textures, fluid motorized slider camera motion, clean specular highlights.',
  },
  {
    id: 'nature-wildlife',
    label: 'Nature and Wildlife',
    description: 'Telephoto natural-history cinematography with organic fur/feather physics and golden-hour realism.',
    promptDirective:
      'ultra-crisp natural history wildlife cinema, telephoto lens bokeh, authentic animal locomotion and fur detail, organic wind and foliage physics, golden-hour natural sunlight.',
  },
  {
    id: 'historical-cinematic',
    label: 'Historical Cinematic',
    description: 'Period-accurate wardrobe, candlelight/torch chiaroscuro, and museum-grade production design.',
    promptDirective:
      'epic period historical cinema, authentic weathered stone and woven linen textures, motivated natural torchlight and window chiaroscuro, sweeping steady tracking camera.',
  },
  {
    id: 'educational-animation',
    label: 'Educational Animation',
    description: 'Crystal-clear instructional visual storytelling with clean cutaways and legible motion pacing.',
    promptDirective:
      'high-clarity 3D educational visualization, clean spatial staging, smooth explanatory camera pans, precise mechanical or scientific motion, soft studio illumination.',
  },
];

export const ASPECT_RATIO_OPTIONS: {
  value: AspectRatio;
  label: string;
  platformHint: string;
}[] = [
  { value: '16:9', label: '16:9 Widescreen', platformHint: 'YouTube & Cinema' },
  { value: '9:16', label: '9:16 Vertical', platformHint: 'Instagram Reels, Shorts, TikTok' },
  { value: '1:1', label: '1:1 Square', platformHint: 'Square Social Feeds' },
  { value: '4:5', label: '4:5 Portrait', platformHint: 'Social Media Portrait' },
];

export const MODEL_STATUS_LABELS: Record<ModelStatus, string> = {
  available: 'Available',
  free_quota_available: 'Free Quota Available',
  busy: 'Busy',
  quota_exhausted: 'Quota Exhausted',
  api_key_required: 'API Key Required',
  billing_required: 'Billing Required (Disabled)',
  offline: 'Offline',
  provider_offline: 'Offline',
  configuration_required: 'Configuration Required',
  disabled: 'Disabled',
  unavailable: 'Offline',
};

export const PROVIDER_STATUS_LABELS: Record<ProviderStatus, string> = {
  operational: 'Available',
  free_quota_available: 'Free Quota Available',
  busy: 'Busy',
  quota_exhausted: 'Quota Exhausted',
  api_key_required: 'API Key Required',
  billing_required: 'Billing Required (Disabled)',
  offline: 'Offline',
  provider_offline: 'Offline',
  configuration_required: 'Configuration Required',
  disabled: 'Disabled',
  error: 'Offline',
};

export function formatModelStatusLabel(status: ModelStatus): string {
  return MODEL_STATUS_LABELS[status] ?? status;
}

export function formatProviderStatusLabel(status: ProviderStatus): string {
  return PROVIDER_STATUS_LABELS[status] ?? status;
}

export function formatRetryAfterLabel(retryAfterSeconds?: number | null): string | null {
  if (!retryAfterSeconds || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) {
    return null;
  }
  const safe = Math.ceil(retryAfterSeconds);
  if (safe < 60) return `Retry in ~${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `Retry in ~${mins}m` : `Retry in ~${mins}m ${rem}s`;
}

export function isModelSelectableForGeneration(
  status: ModelStatus
): status is 'available' | 'free_quota_available' {
  return status === 'available' || status === 'free_quota_available';
}

export function getStylePreset(styleId: CinematicStyleId): VideoStylePreset {
  return VIDEO_STYLES.find((s) => s.id === styleId) ?? VIDEO_STYLES[0];
}

export function buildCinematicPrompt(rawPrompt: string, styleId: CinematicStyleId): string {
  const cleaned = rawPrompt.trim().replace(/\s+/g, ' ');
  const preset = getStylePreset(styleId);
  return `${cleaned}. Style and cinematography: ${preset.promptDirective}`;
}

export function estimateSceneCount(totalDurationSeconds: number, nativeClipSeconds = 6): number {
  const safeDur = clampDurationSeconds(totalDurationSeconds);
  const safeClip = Math.max(2, Math.min(20, nativeClipSeconds));
  if (safeDur <= safeClip) return 1;
  if (safeDur <= 15) return 2;
  if (safeDur <= 60) return 3;
  if (safeDur <= 300) return 4;
  if (safeDur <= 600) return 5;
  return 6;
}

export function buildSceneStoryboard(
  rawPrompt: string,
  styleId: CinematicStyleId,
  totalDurationSeconds: number,
  nativeClipSeconds = 6
): VideoSceneRecord[] {
  const safeDur = clampDurationSeconds(totalDurationSeconds);
  const count = estimateSceneCount(safeDur, nativeClipSeconds);
  const enhancedBase = buildCinematicPrompt(rawPrompt, styleId);
  const perSceneSeconds = Math.max(2, Math.min(nativeClipSeconds, Math.round(safeDur / count)));

  const narrativeBeats = [
    'Establishing opening shot with natural environment framing and coherent character introduction',
    'Smooth mid-action camera tracking preserving exact subject appearance, wardrobe, and lighting direction',
    'Dynamic close-to-medium motion progression with realistic physics and seamless environmental continuity',
    'Atmospheric transitional sweep maintaining consistent color palette, depth of field, and light source',
    'Steady narrative climax shot with fluid character motion and crisp background detail',
    'Resolving closing cinematographic frame with gentle stabilized camera drift',
  ];

  return Array.from({ length: count }, (_, idx) => ({
    sceneIndex: idx + 1,
    title: count === 1 ? 'Primary Scene' : `Scene ${idx + 1} of ${count}`,
    prompt:
      count === 1
        ? enhancedBase
        : `${enhancedBase} — ${narrativeBeats[idx % narrativeBeats.length]}.`,
    targetSeconds: perSceneSeconds,
    status: 'pending' as const,
  }));
}

export function getAvailableResolutionsForModel(model: AiModelConfig | undefined): VideoResolution[] {
  if (!model) return [];
  return model.supportedResolutions;
}

export function getAvailableAspectRatiosForModel(model: AiModelConfig | undefined): AspectRatio[] {
  if (!model) return [];
  return model.supportedAspectRatios;
}

export function getSupportedDurationsForModel(model: AiModelConfig | undefined): number[] {
  if (!model) return [];
  return model.supportedDurations;
}

export function isModelSupportingMode(model: AiModelConfig, mode: GenerationMode): boolean {
  return mode === 'text-to-video' ? model.supportsTextToVideo : model.supportsImageToVideo;
}

export function resolveEffectiveModelStatus(
  model: AiModelConfig,
  provider: ModelProviderConfig | undefined
): ModelStatus {
  if (model.requiresBilling || (provider && provider.requiresBilling)) {
    return 'billing_required';
  }
  if (!model.enabled) return 'disabled';
  if (!provider || !provider.enabled) return 'disabled';
  if (provider.status === 'billing_required') return 'billing_required';
  if (provider.status === 'api_key_required') return 'api_key_required';
  if (
    provider.status === 'offline' ||
    provider.status === 'provider_offline' ||
    provider.status === 'error'
  ) {
    return 'offline';
  }
  if (!provider.configured) return 'configuration_required';
  if (provider.status === 'quota_exhausted' || provider.quotaUsedToday >= provider.quotaLimitDaily) {
    return 'quota_exhausted';
  }
  if (provider.status === 'busy') {
    return 'busy';
  }
  // Never claim 'Free Quota Available' unless backed by an actual provider health probe.
  if (provider.status === 'free_quota_available') {
    return provider.verified === false ? 'busy' : 'free_quota_available';
  }
  if (provider.status === 'operational') {
    return provider.verified === false ? 'busy' : 'available';
  }
  return 'available';
}

export function lookupDurationTierCredits(
  durationSeconds: number,
  tiers?: DurationCreditTier[]
): number {
  const list = tiers && tiers.length > 0 ? tiers : DEFAULT_DURATION_CREDIT_TIERS;
  const clamped = clampDurationSeconds(durationSeconds);
  const matched = list.find((t) => clamped >= t.minSeconds && clamped <= t.maxSeconds);
  if (matched) return Math.max(0, matched.credits);
  const sorted = [...list].sort((a, b) => a.maxSeconds - b.maxSeconds);
  const fallback = sorted.find((t) => clamped <= t.maxSeconds) ?? sorted[sorted.length - 1];
  return Math.max(0, fallback?.credits ?? 5);
}

export function calculateGenerationCreditCost(
  resolution: VideoResolution,
  settings: Pick<
    SystemSettings,
    'cost720p' | 'cost1080p' | 'durationCreditTiers' | 'modelCreditSurcharges'
  >,
  options?: { isOwnerOrAdmin?: boolean; durationSeconds?: number; modelId?: string }
): number {
  if (options?.isOwnerOrAdmin) return 0;
  const dur = options?.durationSeconds ?? 5;
  const tierCost = lookupDurationTierCredits(dur, settings.durationCreditTiers);
  const resSurcharge =
    resolution === '1080p'
      ? Math.max(0, settings.cost1080p - settings.cost720p)
      : Math.max(0, settings.cost720p - 2);
  const modelSurcharge = options?.modelId
    ? Math.max(0, settings.modelCreditSurcharges?.[options.modelId] ?? 0)
    : 0;
  return tierCost + resSurcharge + modelSurcharge;
}

export function evaluateDailyCreditReset(
  credits: UserCredits,
  settings: Pick<SystemSettings, 'dailyLoginBonusCredits' | 'maxDailyGenerations'>,
  todayIsoDate: string
): { updated: UserCredits; bonusAwarded: number; wasReset: boolean } {
  if (credits.lastDailyResetDate === todayIsoDate) {
    return { updated: credits, bonusAwarded: 0, wasReset: false };
  }
  const bonus = Math.max(0, settings.dailyLoginBonusCredits);
  const nowIso = new Date().toISOString();
  return {
    updated: {
      ...credits,
      balance: credits.balance + bonus,
      dailyRemaining: Math.max(0, settings.maxDailyGenerations),
      dailyGenerationsUsed: 0,
      lastDailyResetDate: todayIsoDate,
      totalEarned: credits.totalEarned + bonus,
      updatedAt: nowIso,
    },
    bonusAwarded: bonus,
    wasReset: true,
  };
}

export function findFreeFallbackModels(params: {
  models: AiModelConfig[];
  excludeModelId?: string;
  mode: GenerationMode;
  resolution: VideoResolution;
  aspectRatio?: AspectRatio;
}): AiModelConfig[] {
  return params.models.filter(
    (m) =>
      m.id !== params.excludeModelId &&
      m.enabled &&
      m.isFree &&
      !m.requiresBilling &&
      isModelSupportingMode(m, params.mode) &&
      m.supportedResolutions.includes(params.resolution) &&
      (!params.aspectRatio || m.supportedAspectRatios.includes(params.aspectRatio)) &&
      isModelSelectableForGeneration(m.status)
  );
}

export function validateGenerationRequest(params: {
  mode: GenerationMode;
  prompt: string;
  model: AiModelConfig | undefined;
  provider: ModelProviderConfig | undefined;
  allModels?: AiModelConfig[];
  resolution: VideoResolution;
  aspectRatio: AspectRatio;
  durationSeconds: number;
  credits: UserCredits;
  settings: SystemSettings;
  isOwnerOrAdmin?: boolean;
  allowAutoFallback?: boolean;
}): { ok: true; cost: number } | { ok: false; reason: string; alternativeModelId?: string } {
  if (params.settings.maintenanceMode && !params.isOwnerOrAdmin) {
    return {
      ok: false,
      reason: 'Platform maintenance mode is active. Video generation is temporarily paused.',
    };
  }
  const trimmedPrompt = params.prompt.trim();
  if (trimmedPrompt.length < 5) {
    return {
      ok: false,
      reason: 'Please enter a descriptive prompt of at least 5 characters.',
    };
  }
  if (trimmedPrompt.length > 2000) {
    return {
      ok: false,
      reason: 'Prompt exceeds the 2,000-character limit.',
    };
  }
  if (!params.model) {
    return { ok: false, reason: 'Selected AI model was not found.' };
  }
  if (params.model.requiresBilling || params.provider?.requiresBilling) {
    return {
      ok: false,
      reason: `${params.model.name} is disabled because it requires billing or paid API access. Please choose a free open-source model.`,
    };
  }
  if (!isModelSupportingMode(params.model, params.mode)) {
    return {
      ok: false,
      reason: `${params.model.name} does not support ${params.mode === 'image-to-video' ? 'Image-to-Video' : 'Text-to-Video'} generation.`,
    };
  }

  const effectiveStatus = resolveEffectiveModelStatus(params.model, params.provider);
  if (!isModelSelectableForGeneration(effectiveStatus)) {
    const alternatives = params.allModels
      ? findFreeFallbackModels({
          models: params.allModels,
          excludeModelId: params.model.id,
          mode: params.mode,
          resolution: params.resolution,
          aspectRatio: params.aspectRatio,
        })
      : [];
    const altId = alternatives[0]?.id;

    // If auto-fallback is enabled, allow enqueuing when another free model is ready OR
    // when the requested provider is transiently busy / quota-cooling so the queue engine
    // can retry across mirror providers and fallback models.
    const canQueueWithRetryOrFallback =
      Boolean(params.allowAutoFallback) &&
      (Boolean(altId) || effectiveStatus === 'busy' || effectiveStatus === 'quota_exhausted');

    if (!canQueueWithRetryOrFallback) {
      const retryHint = formatRetryAfterLabel(params.provider?.retryAfterSeconds);
      const statusReasonMap: Record<
        Exclude<ModelStatus, 'available' | 'free_quota_available'>,
        string
      > = {
        configuration_required: `${params.model.name} requires free configuration (${params.model.configRequirement}) or a self-hosted GPU URL.`,
        api_key_required: `${params.model.name} requires a free Hugging Face token (HF_TOKEN — no billing required) for additional ZeroGPU quota.`,
        busy: `${params.model.name} free GPU queue is currently busy.${retryHint ? ` ${retryHint}.` : ''} ${alternatives[0] ? `Try ${alternatives[0].name} or enable Auto-Fallback.` : 'Please retry shortly.'}`,
        quota_exhausted: `${params.model.name} free inference quota has been exhausted.${retryHint ? ` ${retryHint}.` : ''} ${alternatives[0] ? `Try ${alternatives[0].name} or retry later.` : 'Please retry later.'}`,
        billing_required: `${params.model.name} requires a billing-enabled API key and is disabled under the 100% Free-Only policy.`,
        offline: `${params.model.name} upstream free provider is currently offline.`,
        provider_offline: `${params.model.name} upstream free provider is currently offline.`,
        disabled: `${params.model.name} is currently disabled by an administrator.`,
        unavailable: `${params.model.name} free provider is currently offline.`,
      };
      return { ok: false, reason: statusReasonMap[effectiveStatus], alternativeModelId: altId };
    }
  }

  if (!params.model.supportedResolutions.includes(params.resolution)) {
    return {
      ok: false,
      reason: `${params.model.name} natively supports ${params.model.supportedResolutions.join(', ')} only (cannot generate native ${params.resolution} without artificial upscaling).`,
    };
  }
  if (!params.model.supportedAspectRatios.includes(params.aspectRatio)) {
    return {
      ok: false,
      reason: `${params.model.name} only supports aspect ratios: ${params.model.supportedAspectRatios.join(', ')}.`,
    };
  }
  if (
    !Number.isFinite(params.durationSeconds) ||
    params.durationSeconds < 1 ||
    params.durationSeconds > MAX_VIDEO_DURATION_SECONDS
  ) {
    return {
      ok: false,
      reason: `Video duration must be between 1s and ${formatDurationLabel(MAX_VIDEO_DURATION_SECONDS)} (${MAX_VIDEO_DURATION_SECONDS}s).`,
    };
  }
  if (params.durationSeconds > params.model.maxDurationSeconds) {
    return {
      ok: false,
      reason: `${params.model.name} supports durations up to ${formatDurationLabel(params.model.maxDurationSeconds)}.`,
    };
  }

  if (!params.isOwnerOrAdmin) {
    const adminMaxDur = params.settings.maxLongVideoDurationSeconds ?? params.settings.maxVideoDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS;
    if (params.durationSeconds > adminMaxDur) {
      return {
        ok: false,
        reason: `Maximum video duration is currently capped at ${formatDurationLabel(adminMaxDur)} by an administrator.`,
      };
    }
    if (params.credits.dailyRemaining <= 0) {
      return {
        ok: false,
        reason: 'Daily generation limit reached. Your daily allowance resets automatically tomorrow.',
      };
    }
    const cost = calculateGenerationCreditCost(params.resolution, params.settings, {
      durationSeconds: params.durationSeconds,
      modelId: params.model.id,
    });
    if (params.credits.balance < cost) {
      return {
        ok: false,
        reason: `Insufficient credits: ${params.resolution} (${formatDurationLabel(params.durationSeconds)}) requires ${cost} credits, but your balance is ${params.credits.balance}.`,
      };
    }
    return { ok: true, cost };
  }

  return { ok: true, cost: 0 };
}

export function computeRequestFingerprint(parts: {
  userId: string;
  mode: GenerationMode;
  prompt: string;
  style: CinematicStyleId;
  modelId: string;
  resolution: VideoResolution;
  aspectRatio: AspectRatio;
  durationSeconds: number;
  imageSignature?: string;
}): string {
  const raw = [
    parts.userId,
    parts.mode,
    parts.prompt.trim().toLowerCase().replace(/\s+/g, ' '),
    parts.style,
    parts.modelId,
    parts.resolution,
    parts.aspectRatio,
    String(parts.durationSeconds),
    parts.imageSignature ?? '',
  ].join('|');

  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16)}`;
}

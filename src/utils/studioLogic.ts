import type {
  AiModelConfig,
  AspectRatio,
  CameraMovementId,
  CinematicStyleId,
  DurationCreditTier,
  GenerationMode,
  GenerationStage,
  ImageStyleId,
  LightingPresetId,
  ModelProviderConfig,
  ModelStatus,
  ProviderStatus,
  SystemSettings,
  UserCredits,
  VideoResolution,
  VideoSceneRecord,
  VideoStylePreset,
  VideoWorkflowPreset,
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

export function formatMmSsDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const GENERATION_STAGE_LABELS: Record<GenerationStage, string> = {
  waiting_in_queue: 'Waiting in Queue',
  initializing: 'Initializing',
  generating_video: 'Generating Video',
  processing_audio: 'Processing Audio',
  final_rendering: 'Final Rendering',
  completed: 'Completed',
  failed: 'Failed',
};

export function formatGenerationStageLabel(
  stage?: GenerationStage,
  fallbackStatus?: string
): string {
  if (stage && GENERATION_STAGE_LABELS[stage]) {
    return GENERATION_STAGE_LABELS[stage];
  }
  switch (fallbackStatus) {
    case 'queued':
      return 'Waiting in Queue';
    case 'processing':
      return 'Generating Video';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    default:
      return 'Waiting in Queue';
  }
}

export const VIDEO_STYLES: VideoStylePreset[] = [
  {
    id: 'realistic-cinematic',
    label: 'Realistic Cinematic',
    description: 'Anamorphic 35mm depth, natural skin texture, filmic dynamic range, and motivated lighting.',
    promptDirective:
      '35mm anamorphic cinema film, physically accurate lighting and shadows, fine surface textures, smooth stabilized dolly camera motion, consistent temporal framing.',
  },
  {
    id: 'ultra-realistic',
    label: 'Ultra Realistic',
    description: 'Photorealistic optical clarity, lifelike anatomy, micro-detail textures, and real-world physics.',
    promptDirective:
      'photorealistic live-action footage, true-to-life surface details, accurate physics and object contact, detailed natural environment, crisp daylight shadows, zero flicker.',
  },
  {
    id: 'action',
    label: 'Action & Dynamic Stunt',
    description: 'High-energy kinetic framing, motion clarity, impact physics, and dramatic lens momentum.',
    promptDirective:
      'high-stakes action cinema, crisp motion shutter, physically accurate kinetic momentum, dust and debris physics, tight gimbal tracking camera.',
  },
  {
    id: 'horror',
    label: 'Horror & Suspense',
    description: 'Low-key volumetric shadows, eerie fog, suspenseful slow push-ins, and chilled moonlight grading.',
    promptDirective:
      'atmospheric horror cinema, deep chiaroscuro shadows, creeping nocturnal mist, cold blue moonlight contrast, slow deliberate camera push-in.',
  },
  {
    id: 'comedy',
    label: 'Comedy & Lighthearted',
    description: 'Bright high-key warmth, crisp facial timing, vivid scenic detail, and lively balanced framing.',
    promptDirective:
      'bright comedy feature film look, expressive facial timing, warm high-key natural lighting, crisp medium-wide framing.',
  },
  {
    id: 'romance',
    label: 'Romance & Golden Hour',
    description: 'Warm sunset bokeh, tender expression capture, soft key light, and gentle floating camera drift.',
    promptDirective:
      'intimate romantic cinema, warm golden-hour rim light, creamy 50mm lens bokeh, soft wind motion, delicate emotional continuity.',
  },
  {
    id: 'anime',
    label: 'Anime',
    description: 'Theatrical Japanese cel animation with expressive keyframing and luminous background art.',
    promptDirective:
      'theatrical high-budget anime film sequence, clean expressive linework, consistent character proportions across frames, hand-painted atmospheric skies, fluid 24fps sakuga motion.',
  },
  {
    id: '3d-animation',
    label: '3D Animation',
    description: 'Feature-grade physically based 3D rendering with subsurface scattering and smooth rig physics.',
    promptDirective:
      'feature-film 3D CGI animation, physically based materials, global illumination, smooth cinematic camera movement.',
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
      'epic theatrical fantasy cinema, intricate fabric and metal textures, volumetric light beams, realistic atmospheric mist, grounded camera tracking shot.',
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
      'high-end commercial film production, precision studio rim lighting, razor-sharp product textures, fluid motorized slider camera motion.',
  },
  {
    id: 'nature-wildlife',
    label: 'Nature and Wildlife',
    description: 'Telephoto natural-history cinematography with organic fur/feather physics and golden-hour realism.',
    promptDirective:
      'ultra-crisp natural history wildlife cinema, telephoto lens bokeh, authentic animal locomotion and fur detail, organic wind and foliage physics.',
  },
  {
    id: 'historical-cinematic',
    label: 'Historical Cinematic',
    description: 'Period-accurate wardrobe, candlelight/torch chiaroscuro, and museum-grade production design.',
    promptDirective:
      'epic period historical cinema, authentic weathered stone and woven linen textures, motivated natural torchlight and window chiaroscuro.',
  },
  {
    id: 'educational-animation',
    label: 'Educational Biology Animation',
    description: 'Crystal-clear instructional biology storytelling with medical cutaways and clean pacing.',
    promptDirective:
      'high-clarity 3D medical and biological educational visualization, clean anatomical staging, smooth explanatory camera pans, soft studio illumination.',
  },
  {
    id: 'pregnancy-fetal',
    label: 'Pregnancy & Fetal Development',
    description: 'Scientific medical animation visualizing embryonic and fetal growth stages clearly.',
    promptDirective:
      'scientifically accurate medical textbook 3D visualization of embryonic and fetal development in utero, translucent tissue lighting, gentle orbital macro motion.',
  },
  {
    id: 'anatomy-3d',
    label: '3D Human Anatomy Visualization',
    description: 'Layered medical anatomy render detailing skeletal, muscular, or reproductive organs cleanly.',
    promptDirective:
      'clinical 3D human anatomy visualization, museum-grade scientific educational model, neutral laboratory illumination, smooth 360-degree camera orbit.',
  },
];

export const IMAGE_STYLES: {
  id: ImageStyleId;
  label: string;
  description: string;
  promptDirective: string;
}[] = [
  {
    id: 'realistic-character',
    label: 'Realistic Fictional Character',
    description: 'Photorealistic adult studio portrait with accurate anatomy, skin texture, and wardrobe consistency.',
    promptDirective:
      'photorealistic fictional adult portrait photography, natural skin pores, authentic fabric weave, sharp eye catchlights, Leica 85mm lens',
  },
  {
    id: 'cinematic-portrait',
    label: 'Cinematic Portrait',
    description: 'Film-still character study with anamorphic bokeh and motivated key lighting.',
    promptDirective:
      '35mm cinema still frame portrait, dramatic key lighting, rich color grade, shallow depth of field',
  },
  {
    id: 'fashion-artistic',
    label: 'Fashion & Artistic Photography',
    description: 'Editorial studio lighting, sculptural silhouette, and fine texture craft.',
    promptDirective:
      'high-fashion editorial studio photograph, tasteful fine-art sculptural lighting, refined wardrobe textures, medium format Hasselblad look',
  },
  {
    id: 'fantasy',
    label: 'Fantasy Concept Art',
    description: 'Richly illustrated mythical environments and detailed character wardrobe.',
    promptDirective:
      'high-craft fantasy concept artwork, intricate armor and cloak embroidery, volumetric atmospheric lighting',
  },
  {
    id: 'anime',
    label: 'Anime Illustration',
    description: 'Crisp theatrical cel art with expressive eyes and luminous palette.',
    promptDirective:
      'theatrical anime key visual illustration, crisp cel shading, expressive eyes, detailed background matte painting',
  },
  {
    id: 'cartoon',
    label: 'Stylized Cartoon',
    description: 'Clean graphic lines, charming proportions, and bold color blocking.',
    promptDirective:
      'stylized 2D cartoon character illustration, bold clean linework, harmonious palette, crisp shapes',
  },
  {
    id: '3d-render',
    label: '3D CGI Character / Render',
    description: 'Physically based 3D model with clean studio subsurface scattering.',
    promptDirective:
      'high-detail 3D CGI render, physically based shading, soft studio rim light, Octane render clarity',
  },
  {
    id: 'anatomy-medical',
    label: 'Human Anatomy Textbook Diagram',
    description: 'Scientifically accurate non-erotic adult male or female biological anatomy plate.',
    promptDirective:
      'scientifically accurate medical textbook human anatomy illustration, clean neutral white clinical background, precise anatomical proportions, educational plate',
  },
  {
    id: 'reproductive-anatomy',
    label: 'Reproductive Biology Illustration',
    description: 'Educational biological diagram illustrating adult human reproductive systems for students.',
    promptDirective:
      'scientific biology textbook cross-section anatomical diagram of the adult human reproductive system, clinical neutral palette, medically accurate, educational schematic',
  },
];

export const CAMERA_MOVEMENT_OPTIONS: {
  id: CameraMovementId;
  label: string;
  directive: string;
}[] = [
  { id: 'auto', label: 'Auto (Match Prompt)', directive: '' },
  { id: 'cinematic-movement', label: 'Cinematic Camera Movement', directive: 'fluid theatrical stabilized cinema camera choreography' },
  { id: 'zoom-in', label: 'Zoom In', directive: 'smooth optical lens zoom-in toward the focal subject' },
  { id: 'zoom-out', label: 'Zoom Out', directive: 'smooth optical lens zoom-out revealing the surrounding world' },
  { id: 'pan-left', label: 'Pan Left', directive: 'smooth horizontal camera pan left across the scene' },
  { id: 'pan-right', label: 'Pan Right', directive: 'smooth horizontal camera pan right across the scene' },
  { id: 'tilt-up', label: 'Tilt Up', directive: 'vertical camera tilt upward revealing vertical height and sky' },
  { id: 'tilt-down', label: 'Tilt Down', directive: 'vertical camera tilt downward from sky/ceiling onto the subject' },
  { id: 'dolly-in', label: 'Dolly In', directive: 'physical stabilized forward dolly push-in on tracks' },
  { id: 'dolly-out', label: 'Dolly Out', directive: 'physical stabilized backward dolly pull-out on tracks' },
  { id: 'tracking-follow', label: 'Tracking Shot', directive: 'fluid side-tracking camera following the subject continuously' },
  { id: 'drone-shot', label: 'Drone Shot', directive: 'elevated sweeping aerial drone flight perspective' },
  { id: 'close-up-macro', label: 'Close-Up Macro', directive: 'intimate close-up macro lens focus with crisp subject foreground' },
  { id: 'wide-angle', label: 'Wide Angle', directive: '24mm wide-angle establishing lens capturing full environment depth' },
  { id: 'first-person-view', label: 'First Person View (POV)', directive: 'immersive eye-level first-person POV camera perspective' },
  { id: 'third-person-view', label: 'Third Person View', directive: 'over-the-shoulder / third-person follow camera perspective' },
  { id: 'static-locked', label: 'Static Tripod Lock', directive: 'steady tripod-locked camera frame with zero camera shake' },
  { id: 'aerial-crane', label: 'Aerial / Crane Rise', directive: 'sweeping elevated crane rise revealing scenic scale' },
];

export const VIDEO_WORKFLOW_PRESETS: {
  id: VideoWorkflowPreset;
  label: string;
  mode: GenerationMode;
  hint: string;
}[] = [
  { id: 'standard', label: 'Standard Prompt', mode: 'text-to-video', hint: 'Direct Text-to-Video scene' },
  { id: 'cinematic-film', label: 'Text-to-Cinematic-Film', mode: 'text-to-video', hint: 'Anamorphic theatrical storytelling' },
  { id: 'story-to-video', label: 'AI Story-to-Video', mode: 'text-to-video', hint: 'Connected multi-beat story continuity' },
  { id: 'first-last-frame', label: 'First & Last Frame', mode: 'image-to-video', hint: 'Anchor start & optional end keyframe' },
  { id: 'character-reference', label: 'Character Reference', mode: 'image-to-video', hint: 'Lock face, hair & wardrobe identity' },
  { id: 'style-reference', label: 'Style Reference', mode: 'image-to-video', hint: 'Transfer artistic palette & look' },
  { id: 'product-reference', label: 'Product Reference', mode: 'image-to-video', hint: 'Showcase exact uploaded product' },
  { id: 'multi-reference', label: 'Multiple Reference Images', mode: 'image-to-video', hint: 'Combine up to 3 character/style refs' },
  { id: 'extend-video', label: 'Extend Existing Video', mode: 'video-to-video', hint: 'Continue previous scene seamlessly' },
  { id: 'ai-edit', label: 'AI Video Edit / Restyle', mode: 'video-to-video', hint: 'Background, lighting, stabilize or upscale' },
];

export const VIDEO_EDITING_PRESETS: { id: string; label: string; instruction: string }[] = [
  { id: 'extend', label: 'Extend / Continue Scene', instruction: 'Continue the previous action seamlessly without visual jumps.' },
  { id: 'replace-bg', label: 'Replace Background', instruction: 'Replace the background with a cinematic evening city skyline while keeping foreground motion crisp.' },
  { id: 'change-lighting', label: 'Change Lighting (Golden Hour)', instruction: 'Relight the scene with warm golden-hour rim sunlight.' },
  { id: 'change-weather', label: 'Change Weather (Rain & Mist)', instruction: 'Add atmospheric evening rain, cool contrast, and mist.' },
  { id: 'stabilize', label: 'Stabilize Camera', instruction: 'Stabilize handheld camera shake using smooth motion compensation.' },
  { id: 'upscale', label: 'Upscale Video', instruction: 'Upscale output cleanly to higher clarity and sharpness.' },
  { id: 'outpaint', label: 'Expand Video Frame (Outpainting)', instruction: 'Expand frame canvas smoothly into widescreen 16:9 cinema format.' },
  { id: 'remove-element', label: 'Remove Unwanted Elements / Clean Frame', instruction: 'Denoise and clean unwanted distractions from the frame edges.' },
];

export const LIGHTING_PRESET_OPTIONS: {
  id: LightingPresetId;
  label: string;
  directive: string;
}[] = [
  { id: 'auto', label: 'Auto (Match Prompt)', directive: '' },
  { id: 'natural-daylight', label: 'Natural Daylight', directive: 'crisp balanced outdoor daylight with soft natural shadows' },
  { id: 'golden-hour', label: 'Golden Hour Sunset', directive: 'warm golden-hour sunlight with soft rim highlights' },
  { id: 'studio-softbox', label: 'Studio Softbox Key', directive: 'clean balanced 3-point studio softbox lighting' },
  { id: 'moody-low-key', label: 'Moody Low-Key Night', directive: 'low-key cinematic night illumination with cool atmospheric shadows' },
  { id: 'dramatic-chiaroscuro', label: 'Dramatic Chiaroscuro', directive: 'high-contrast directional window and practical light beams' },
  { id: 'clinical-clean', label: 'Clinical Educational Light', directive: 'even diffuse medical visualization lighting for maximum clarity' },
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

export function buildCinematicPrompt(
  rawPrompt: string,
  styleId: CinematicStyleId,
  options?: {
    cameraMovement?: CameraMovementId;
    lightingPreset?: LightingPresetId;
    characterDescriptor?: string;
    characterLockNote?: string;
  }
): string {
  const cleaned = rawPrompt.trim().replace(/\s+/g, ' ');
  const preset = getStylePreset(styleId);
  const parts = [cleaned];
  if (options?.characterDescriptor) {
    parts.push(`Featured Character Appearance Lock: ${options.characterDescriptor.trim()}`);
  }
  if (options?.characterLockNote) {
    parts.push(options.characterLockNote.trim());
  }
  const cam = CAMERA_MOVEMENT_OPTIONS.find((c) => c.id === options?.cameraMovement);
  if (cam?.directive) {
    parts.push(`Camera: ${cam.directive}`);
  }
  const light = LIGHTING_PRESET_OPTIONS.find((l) => l.id === options?.lightingPreset);
  if (light?.directive) {
    parts.push(`Lighting: ${light.directive}`);
  }
  parts.push(`Style & Cinematography: ${preset.promptDirective}`);
  return parts.join('. ');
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
  nativeClipSeconds = 6,
  options?: {
    cameraMovement?: CameraMovementId;
    lightingPreset?: LightingPresetId;
    characterDescriptor?: string;
    characterLockNote?: string;
  }
): VideoSceneRecord[] {
  const safeDur = clampDurationSeconds(totalDurationSeconds);
  const count = estimateSceneCount(safeDur, nativeClipSeconds);
  const enhancedBase = buildCinematicPrompt(rawPrompt, styleId, options);
  const perSceneSeconds = Math.max(2, Math.min(nativeClipSeconds, Math.round(safeDur / count)));

  const narrativeBeats = [
    'Establishing opening shot preserving exact requested subject(s) and environment without extra people',
    'Smooth mid-action camera tracking keeping identical character appearance, wardrobe, and lighting direction',
    'Focused close-to-medium progression preserving exact physics, motion, and environmental continuity',
    'Continuous atmospheric transition maintaining exact same characters, palette, and light source',
    'Climactic narrative shot with consistent subject identity and clean background detail',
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
  if (mode === 'video-to-video') {
    return model.supportsVideoToVideo ?? (model.isFree && !model.requiresBilling);
  }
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
      : resolution === '480p'
      ? 0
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
      reason: `${params.model.name} does not support ${params.mode === 'image-to-video' ? 'Image-to-Video' : params.mode === 'video-to-video' ? 'Video-to-Video' : 'Text-to-Video'} generation.`,
    };
  }

  const effectiveStatus = resolveEffectiveModelStatus(params.model, params.provider);
  if (!isModelSelectableForGeneration(effectiveStatus) && params.mode !== 'video-to-video') {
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
    const adminMaxDur =
      params.settings.maxLongVideoDurationSeconds ??
      params.settings.maxVideoDurationSeconds ??
      MAX_VIDEO_DURATION_SECONDS;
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

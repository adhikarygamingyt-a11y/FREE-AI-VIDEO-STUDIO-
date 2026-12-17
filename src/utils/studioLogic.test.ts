import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCinematicPrompt,
  buildSceneStoryboard,
  calculateGenerationCreditCost,
  clampDurationSeconds,
  combineMinutesAndSeconds,
  computeRequestFingerprint,
  DEFAULT_DURATION_CREDIT_TIERS,
  DEVELOPER_BRANDING_TEXT,
  evaluateDailyCreditReset,
  findFreeFallbackModels,
  formatDurationLabel,
  formatModelStatusLabel,
  formatProviderStatusLabel,
  formatRetryAfterLabel,
  getAvailableAspectRatiosForModel,
  getAvailableResolutionsForModel,
  isModelSelectableForGeneration,
  MAX_VIDEO_DURATION_SECONDS,
  OFFICIAL_OWNER_EMAIL,
  OWNER_STATUS_BADGE,
  resolveEffectiveModelStatus,
  splitMinutesAndSeconds,
  validateGenerationRequest,
  VIDEO_STYLES,
} from './studioLogic';
import type { AiModelConfig, ModelProviderConfig, SystemSettings, UserCredits } from '../types/studio';

const baseSettings: SystemSettings = {
  id: 'global',
  newUserFreeCredits: 10,
  dailyLoginBonusCredits: 5,
  cost720p: 2,
  cost1080p: 5,
  maxDailyGenerations: 10,
  maxVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
  maxLongVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
  durationCreditTiers: DEFAULT_DURATION_CREDIT_TIERS,
  modelCreditSurcharges: {},
  maintenanceMode: false,
  freeOnlyMode: true,
  developerBrandingEnabled: true,
  developerBrandingStyle: 'gradient',
  updatedAt: '2026-12-14T00:00:00.000Z',
};

const sampleModel720: AiModelConfig = {
  id: 'ltx-video',
  name: 'LTX-Video 0.9.5',
  family: 'Lightricks',
  providerId: 'huggingface-spaces',
  providerName: 'Free ZeroGPU Spaces',
  isFree: true,
  requiresBilling: false,
  supportsTextToVideo: true,
  supportsImageToVideo: true,
  supportedResolutions: ['720p'],
  maxResolution: '720p',
  supportedAspectRatios: ['16:9', '9:16', '1:1'],
  supportedDurations: [5, 15, 30, 50, 60, 180, 300, 600, 900, 1250],
  maxDurationSeconds: 1250,
  nativeClipSeconds: 6,
  defaultQualityNotes: 'Fast 720p cinema motion',
  limitationsNote: 'Native 720p max; does not natively output 1080p.',
  quotaInfo: '100% Free ZeroGPU Space / HF Inference',
  enabled: true,
  status: 'free_quota_available',
  verified: true,
  configRequirement: 'Free ZeroGPU Space or HF_TOKEN',
  updatedAt: '2026-12-14T00:00:00.000Z',
};

const fallbackModel720: AiModelConfig = {
  ...sampleModel720,
  id: 'wan-2.1',
  name: 'Wan 2.1 (14B Cinema)',
  family: 'Alibaba Wan AI',
  status: 'free_quota_available',
  verified: true,
};

const billingRequiredModel: AiModelConfig = {
  ...sampleModel720,
  id: 'google-veo',
  name: 'Google Veo (Omni Flash)',
  family: 'Google DeepMind',
  providerId: 'google-veo',
  providerName: 'Google Veo API',
  isFree: false,
  requiresBilling: true,
  supportedResolutions: ['720p', '1080p'],
  maxResolution: '1080p',
  enabled: false,
  status: 'billing_required',
};

const activeProvider: ModelProviderConfig = {
  id: 'huggingface-spaces',
  name: 'Hugging Face Free ZeroGPU Spaces',
  adapterType: 'huggingface-spaces',
  isFree: true,
  requiresBilling: false,
  enabled: true,
  configured: true,
  verified: true,
  status: 'free_quota_available',
  quotaLimitDaily: 50,
  quotaUsedToday: 2,
  lastError: null,
  configHint: 'Optional HF_TOKEN',
  updatedAt: '2026-12-14T00:00:00.000Z',
};

const billingProvider: ModelProviderConfig = {
  id: 'google-veo',
  name: 'Google Veo API',
  adapterType: 'google-veo',
  isFree: false,
  requiresBilling: true,
  enabled: false,
  configured: false,
  verified: true,
  status: 'billing_required',
  quotaLimitDaily: 0,
  quotaUsedToday: 0,
  lastError: 'Billing required — disabled under Free-Only Mode',
  configHint: 'Disabled',
  updatedAt: '2026-12-14T00:00:00.000Z',
};

const sampleCredits: UserCredits = {
  userId: 'user_1',
  balance: 10,
  reservedCredits: 0,
  dailyRemaining: 5,
  dailyGenerationsUsed: 0,
  lastDailyResetDate: '2026-12-14',
  totalEarned: 10,
  totalSpent: 0,
  updatedAt: '2026-12-14T00:00:00.000Z',
};

test('developer branding and official owner constants are exact', () => {
  assert.equal(DEVELOPER_BRANDING_TEXT, 'WEBSITE MADE BY ABIR ADHIKARY');
  assert.equal(OFFICIAL_OWNER_EMAIL, 'adhikarygamingyt@gmail.com');
  assert.equal(OWNER_STATUS_BADGE, 'OWNER — UNLIMITED ACCESS');
});

test('all 12 requested cinematic video styles are available', () => {
  assert.equal(VIDEO_STYLES.length, 12);
  const labels = VIDEO_STYLES.map((s) => s.label);
  assert.ok(labels.includes('Realistic Cinematic'));
  assert.ok(labels.includes('Ultra Realistic'));
  assert.ok(labels.includes('Science Fiction'));
  assert.ok(labels.includes('Professional Commercial'));
  assert.ok(labels.includes('Nature and Wildlife'));
  assert.ok(labels.includes('Historical Cinematic'));
  assert.ok(labels.includes('Educational Animation'));
});

test('model capability gating never exposes unsupported 1080p or 4:5 options', () => {
  assert.deepEqual(getAvailableResolutionsForModel(sampleModel720), ['720p']);
  assert.deepEqual(getAvailableAspectRatiosForModel(sampleModel720), ['16:9', '9:16', '1:1']);
});

test('smart status labels and selectability enforce honest free-only availability and never show unverified Free Quota Available', () => {
  assert.equal(formatModelStatusLabel('free_quota_available'), 'Free Quota Available');
  assert.equal(formatModelStatusLabel('busy'), 'Busy');
  assert.equal(formatModelStatusLabel('offline'), 'Offline');
  assert.equal(formatProviderStatusLabel('operational'), 'Available');
  assert.equal(formatProviderStatusLabel('busy'), 'Busy');
  assert.equal(formatProviderStatusLabel('offline'), 'Offline');
  assert.equal(formatRetryAfterLabel(45), 'Retry in ~45s');
  assert.equal(formatRetryAfterLabel(90), 'Retry in ~1m 30s');
  assert.equal(formatModelStatusLabel('billing_required'), 'Billing Required (Disabled)');
  assert.equal(isModelSelectableForGeneration('available'), true);
  assert.equal(isModelSelectableForGeneration('free_quota_available'), true);
  assert.equal(isModelSelectableForGeneration('busy'), false);
  assert.equal(isModelSelectableForGeneration('offline'), false);
  assert.equal(isModelSelectableForGeneration('quota_exhausted'), false);
  assert.equal(isModelSelectableForGeneration('billing_required'), false);

  assert.equal(resolveEffectiveModelStatus(sampleModel720, activeProvider), 'free_quota_available');
  assert.equal(
    resolveEffectiveModelStatus(sampleModel720, { ...activeProvider, verified: false }),
    'busy'
  );
  assert.equal(
    resolveEffectiveModelStatus(sampleModel720, { ...activeProvider, status: 'offline' }),
    'offline'
  );
  assert.equal(resolveEffectiveModelStatus(billingRequiredModel, billingProvider), 'billing_required');
  assert.equal(
    resolveEffectiveModelStatus(sampleModel720, { ...activeProvider, configured: false }),
    'configuration_required'
  );
  assert.equal(
    resolveEffectiveModelStatus(sampleModel720, { ...activeProvider, quotaUsedToday: 50 }),
    'quota_exhausted'
  );
  assert.equal(
    resolveEffectiveModelStatus({ ...sampleModel720, enabled: false }, activeProvider),
    'disabled'
  );
});

test('owner/admin bypasses credit balance & daily generation limits cleanly', () => {
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { isOwnerOrAdmin: true }), 0);
  assert.equal(calculateGenerationCreditCost('1080p', baseSettings, { isOwnerOrAdmin: true }), 0);

  const ownerValid = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A misty mountain river flowing past ancient cedars.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: { ...sampleCredits, balance: 0, dailyRemaining: 0 },
    settings: baseSettings,
    isOwnerOrAdmin: true,
  });
  assert.deepEqual(ownerValid, { ok: true, cost: 0 });
});

test('billing-required models are always rejected and free fallback selection works', () => {
  const veoRejected = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A futuristic glass train gliding over emerald fields.',
    model: billingRequiredModel,
    provider: billingProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: sampleCredits,
    settings: baseSettings,
    isOwnerOrAdmin: true,
  });
  assert.equal(veoRejected.ok, false);

  const fallbacks = findFreeFallbackModels({
    models: [sampleModel720, fallbackModel720, billingRequiredModel],
    excludeModelId: 'ltx-video',
    mode: 'text-to-video',
    resolution: '720p',
  });
  assert.deepEqual(
    fallbacks.map((m) => m.id),
    ['wan-2.1']
  );

  const exhaustedWithAutoFallback = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A futuristic glass train gliding over emerald fields.',
    model: { ...sampleModel720, status: 'quota_exhausted' },
    provider: { ...activeProvider, status: 'quota_exhausted', quotaUsedToday: 50 },
    allModels: [sampleModel720, fallbackModel720],
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: sampleCredits,
    settings: baseSettings,
    allowAutoFallback: true,
  });
  assert.deepEqual(exhaustedWithAutoFallback, { ok: true, cost: 5 });
});

test('duration credit schedule and daily login reset work deterministically', () => {
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 5 }), 5);
  assert.equal(calculateGenerationCreditCost('1080p', baseSettings, { durationSeconds: 5 }), 8);
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 10 }), 10);
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 30 }), 35);
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 60 }), 70);
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 1200 }), 2000);

  const sameDay = evaluateDailyCreditReset(sampleCredits, baseSettings, '2026-12-14');
  assert.equal(sameDay.wasReset, false);
  assert.equal(sameDay.bonusAwarded, 0);
  assert.equal(sameDay.updated.balance, 10);

  const nextDay = evaluateDailyCreditReset(sampleCredits, baseSettings, '2026-12-15');
  assert.equal(nextDay.wasReset, true);
  assert.equal(nextDay.bonusAwarded, 5);
  assert.equal(nextDay.updated.balance, 15);
  assert.equal(nextDay.updated.dailyRemaining, 10);
});

test('validateGenerationRequest blocks unsupported resolution, insufficient credits, and maintenance mode', () => {
  const unsupportedRes = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A clockmaker working at dawn in golden window light.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '1080p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: sampleCredits,
    settings: baseSettings,
  });
  assert.equal(unsupportedRes.ok, false);

  const lowBalance = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A clockmaker working at dawn in golden window light.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: { ...sampleCredits, balance: 1 },
    settings: baseSettings,
  });
  assert.equal(lowBalance.ok, false);

  const valid = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A clockmaker working at dawn in golden window light.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    credits: sampleCredits,
    settings: baseSettings,
  });
  assert.deepEqual(valid, { ok: true, cost: 5 });
});

test('cinematic prompt builder and duplicate fingerprint produce deterministic output', () => {
  const enhanced = buildCinematicPrompt('Ocean waves crashing on basalt cliffs', 'ultra-realistic');
  assert.ok(enhanced.includes('Ocean waves crashing on basalt cliffs'));
  assert.ok(enhanced.includes('photorealistic'));

  const fp1 = computeRequestFingerprint({
    userId: 'u1',
    mode: 'text-to-video',
    prompt: '  Ocean   waves ',
    style: 'ultra-realistic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
  });
  const fp2 = computeRequestFingerprint({
    userId: 'u1',
    mode: 'text-to-video',
    prompt: 'ocean waves',
    style: 'ultra-realistic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
  });
  assert.equal(fp1, fp2);
});

test('extended duration helpers enforce 20m 50s (1250s) ceiling and format cleanly', () => {
  assert.equal(MAX_VIDEO_DURATION_SECONDS, 1250);
  assert.equal(clampDurationSeconds(0), 1);
  assert.equal(clampDurationSeconds(1500), 1250);
  assert.equal(combineMinutesAndSeconds(20, 55), 1250);
  assert.equal(combineMinutesAndSeconds(20, 50), 1250);
  assert.deepEqual(splitMinutesAndSeconds(1250), { minutes: 20, seconds: 50 });
  assert.equal(formatDurationLabel(50), '50s');
  assert.equal(formatDurationLabel(60), '1m');
  assert.equal(formatDurationLabel(1250), '20m 50s');
});

test('duration-aware credit cost and validation accept up to 20m 50s and reject 1251s', () => {
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 50 }), 70);
  assert.equal(calculateGenerationCreditCost('720p', baseSettings, { durationSeconds: 1250 }), 2000);
  assert.equal(
    calculateGenerationCreditCost('1080p', baseSettings, {
      isOwnerOrAdmin: true,
      durationSeconds: 1250,
    }),
    0
  );

  const ok50 = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A misty canyon river curving under golden dawn clouds.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 50,
    credits: { ...sampleCredits, balance: 100 },
    settings: baseSettings,
  });
  assert.deepEqual(ok50, { ok: true, cost: 70 });

  const okMax = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A misty canyon river curving under golden dawn clouds.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 1250,
    credits: { ...sampleCredits, balance: 2500 },
    settings: baseSettings,
  });
  assert.deepEqual(okMax, { ok: true, cost: 2000 });

  const storyboard = buildSceneStoryboard(
    'A misty canyon river curving under golden dawn clouds.',
    'nature-wildlife',
    120,
    6
  );
  assert.equal(storyboard.length, 4);
  assert.equal(storyboard[0].sceneIndex, 1);

  const tooLong = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A misty canyon river curving under golden dawn clouds.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 1251,
    credits: sampleCredits,
    settings: baseSettings,
    isOwnerOrAdmin: true,
  });
  assert.equal(tooLong.ok, false);

  const zeroSec = validateGenerationRequest({
    mode: 'text-to-video',
    prompt: 'A misty canyon river curving under golden dawn clouds.',
    model: sampleModel720,
    provider: activeProvider,
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 0,
    credits: sampleCredits,
    settings: baseSettings,
    isOwnerOrAdmin: true,
  });
  assert.equal(zeroSec.ok, false);
});

